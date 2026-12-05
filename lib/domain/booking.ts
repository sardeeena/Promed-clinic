import type { DatabaseSync } from 'node:sqlite';

export interface TimeSlot {
  startTime: string;
  endTime: string;
  available: boolean;
  reason?: 'booked' | 'leave' | 'past';
}

export function getCairoTodayIso(now = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

export function getCairoCurrentTimeHHMM(now = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return formatter.format(now);
}

export function getDayOfWeekFromIsoDate(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCDay();
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function normalizePhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) return `20${digits.slice(1)}`;
  return digits;
}

export function generateTimeSlotsFromWindow(
  startTime: string,
  endTime: string,
  durationMinutes: number
): Array<{ startTime: string; endTime: string }> {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  if (durationMinutes <= 0 || endMin <= startMin) return [];

  const slots: Array<{ startTime: string; endTime: string }> = [];
  for (let cur = startMin; cur + durationMinutes <= endMin; cur += durationMinutes) {
    slots.push({
      startTime: formatMinutesToHHMM(cur),
      endTime: formatMinutesToHHMM(cur + durationMinutes),
    });
  }
  return slots;
}

export function getDoctorAvailableSlots(
  db: DatabaseSync,
  doctorId: number,
  isoDate: string,
  now = new Date()
): TimeSlot[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return [];

  const todayIso = getCairoTodayIso(now);
  if (isoDate < todayIso) return [];

  const onLeave = db
    .prepare(
      `SELECT id FROM doctor_leaves
       WHERE doctor_id = ? AND start_date <= ? AND end_date >= ?
       LIMIT 1`
    )
    .get(doctorId, isoDate, isoDate);

  if (onLeave) return [];

  const dow = getDayOfWeekFromIsoDate(isoDate);
  const schedules = db
    .prepare(
      `SELECT start_time, end_time, slot_duration_minutes
       FROM doctor_schedules
       WHERE doctor_id = ? AND day_of_week = ? AND is_active = 1
       ORDER BY start_time ASC`
    )
    .all(doctorId, dow) as Array<{
    start_time: string;
    end_time: string;
    slot_duration_minutes: number;
  }>;

  if (schedules.length === 0) return [];

  const bookedRows = db
    .prepare(
      `SELECT start_time FROM appointments
       WHERE doctor_id = ? AND appointment_date = ?
         AND status NOT IN ('cancelled', 'no_show', 'rescheduled')`
    )
    .all(doctorId, isoDate) as Array<{ start_time: string }>;

  const bookedSet = new Set(bookedRows.map((r) => r.start_time));
  const currentHHMM = isoDate === todayIso ? getCairoCurrentTimeHHMM(now) : null;

  const result: TimeSlot[] = [];
  for (const sched of schedules) {
    const generated = generateTimeSlotsFromWindow(
      sched.start_time,
      sched.end_time,
      sched.slot_duration_minutes
    );
    for (const s of generated) {
      if (bookedSet.has(s.startTime)) {
        result.push({ ...s, available: false, reason: 'booked' });
      } else if (currentHHMM && s.startTime <= currentHHMM) {
        result.push({ ...s, available: false, reason: 'past' });
      } else {
        result.push({ ...s, available: true });
      }
    }
  }
  return result;
}

export function canPatientCancelOnline(
  appointmentDate: string,
  startTime: string,
  minNoticeHours: number,
  now = new Date()
): { allowed: boolean; reason?: string } {
  const [y, m, d] = appointmentDate.split('-').map(Number);
  const [hh, mm] = startTime.split(':').map(Number);
  // Egypt is UTC+2 (no DST / standard offset handled via Cairo comparison)
  const cairoNowStr = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);
  const [datePart, timePart] = cairoNowStr.split(' ');
  const [ny, nm, nd] = datePart.split('-').map(Number);
  const [nhh, nmm] = timePart.split(':').map(Number);

  const apptUtc = Date.UTC(y, m - 1, d, hh, mm);
  const nowUtc = Date.UTC(ny, nm - 1, nd, nhh, nmm);
  const hoursDiff = (apptUtc - nowUtc) / (1000 * 60 * 60);

  if (hoursDiff < 0) {
    return { allowed: false, reason: 'past_appointment' };
  }
  if (hoursDiff < minNoticeHours) {
    return { allowed: false, reason: 'inside_notice_window' };
  }
  return { allowed: true };
}

export interface DuplicatePatientMatch {
  id: number;
  patient_number: string;
  full_name: string;
  phone: string;
  email: string | null;
  match_reason: 'phone' | 'email' | 'national_id';
}

export function findPotentialDuplicatePatients(
  db: DatabaseSync,
  input: { phone: string; email?: string | null; nationalIdOrPassport?: string | null }
): DuplicatePatientMatch[] {
  const normPhone = normalizePhoneNumber(input.phone);
  const matches: DuplicatePatientMatch[] = [];
  const seenIds = new Set<number>();

  if (normPhone.length >= 6) {
    const byPhone = db
      .prepare(
        `SELECT id, patient_number, full_name, phone, email
         FROM patients WHERE phone_normalized = ?`
      )
      .all(normPhone) as Array<{
      id: number;
      patient_number: string;
      full_name: string;
      phone: string;
      email: string | null;
    }>;
    for (const row of byPhone) {
      if (!seenIds.has(row.id)) {
        seenIds.add(row.id);
        matches.push({ ...row, match_reason: 'phone' });
      }
    }
  }

  if (input.email && input.email.trim().length > 3) {
    const byEmail = db
      .prepare(
        `SELECT id, patient_number, full_name, phone, email
         FROM patients WHERE LOWER(email) = LOWER(?)`
      )
      .all(input.email.trim()) as Array<{
      id: number;
      patient_number: string;
      full_name: string;
      phone: string;
      email: string | null;
    }>;
    for (const row of byEmail) {
      if (!seenIds.has(row.id)) {
        seenIds.add(row.id);
        matches.push({ ...row, match_reason: 'email' });
      }
    }
  }

  if (input.nationalIdOrPassport && input.nationalIdOrPassport.trim().length >= 5) {
    const byDoc = db
      .prepare(
        `SELECT id, patient_number, full_name, phone, email
         FROM patients WHERE LOWER(national_id_or_passport) = LOWER(?)`
      )
      .all(input.nationalIdOrPassport.trim()) as Array<{
      id: number;
      patient_number: string;
      full_name: string;
      phone: string;
      email: string | null;
    }>;
    for (const row of byDoc) {
      if (!seenIds.has(row.id)) {
        seenIds.add(row.id);
        matches.push({ ...row, match_reason: 'national_id' });
      }
    }
  }

  return matches;
}
