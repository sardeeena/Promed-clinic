import type { SupabaseClient } from '@supabase/supabase-js';

export interface TimeSlot {
  startTime: string;
  endTime: string;
  available: boolean;
  reason?: 'booked' | 'leave' | 'past' | 'holiday';
}

export interface ScheduleWindow {
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  break_start?: string | null;
  break_end?: string | null;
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
  const parts = hhmm.split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  return h * 60 + m;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function normalizeHHMM(timeStr: string): string {
  return timeStr.slice(0, 5);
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
  durationMinutes: number,
  breakStart?: string | null,
  breakEnd?: string | null
): Array<{ startTime: string; endTime: string }> {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  const bStartMin = breakStart ? parseTimeToMinutes(breakStart) : null;
  const bEndMin = breakEnd ? parseTimeToMinutes(breakEnd) : null;

  if (durationMinutes <= 0 || endMin <= startMin) return [];

  const slots: Array<{ startTime: string; endTime: string }> = [];
  for (let cur = startMin; cur + durationMinutes <= endMin; cur += durationMinutes) {
    const slotEnd = cur + durationMinutes;
    if (
      bStartMin !== null &&
      bEndMin !== null &&
      cur < bEndMin &&
      slotEnd > bStartMin
    ) {
      continue;
    }
    slots.push({
      startTime: formatMinutesToHHMM(cur),
      endTime: formatMinutesToHHMM(slotEnd),
    });
  }
  return slots;
}

export function computeSlotsFromScheduleWindows(params: {
  schedules: ScheduleWindow[];
  bookedStartTimes: string[];
  isoDate: string;
  isHolidayClosed?: boolean;
  isDoctorOnLeave?: boolean;
  now?: Date;
}): TimeSlot[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.isoDate)) return [];
  if (params.isHolidayClosed || params.isDoctorOnLeave) return [];

  const now = params.now ?? new Date();
  const todayIso = getCairoTodayIso(now);
  if (params.isoDate < todayIso) return [];
  if (params.schedules.length === 0) return [];

  const bookedSet = new Set(params.bookedStartTimes.map(normalizeHHMM));
  const currentHHMM = params.isoDate === todayIso ? getCairoCurrentTimeHHMM(now) : null;

  const result: TimeSlot[] = [];
  for (const sched of params.schedules) {
    const generated = generateTimeSlotsFromWindow(
      sched.start_time,
      sched.end_time,
      sched.slot_duration_minutes,
      sched.break_start,
      sched.break_end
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

export async function getDoctorAvailableSlots(
  supabase: SupabaseClient,
  doctorId: string,
  isoDate: string,
  now = new Date()
): Promise<TimeSlot[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return [];

  const todayIso = getCairoTodayIso(now);
  if (isoDate < todayIso) return [];

  const { data: doctor } = await supabase
    .from('doctors')
    .select('id, branch_id, is_active')
    .eq('id', doctorId)
    .maybeSingle();

  if (!doctor || !doctor.is_active) return [];

  const [{ data: holidays }, { data: leaves }, { data: schedules }, { data: booked }] =
    await Promise.all([
      supabase
        .from('holidays')
        .select('id')
        .eq('branch_id', doctor.branch_id)
        .eq('holiday_date', isoDate)
        .eq('is_closed', true)
        .limit(1),
      supabase
        .from('doctor_leaves')
        .select('id')
        .eq('doctor_id', doctorId)
        .lte('start_date', isoDate)
        .gte('end_date', isoDate)
        .limit(1),
      supabase
        .from('doctor_schedules')
        .select('start_time, end_time, slot_duration_minutes, break_start, break_end')
        .eq('doctor_id', doctorId)
        .eq('day_of_week', getDayOfWeekFromIsoDate(isoDate))
        .eq('is_active', true)
        .order('start_time', { ascending: true }),
      supabase
        .from('appointments')
        .select('start_time')
        .eq('doctor_id', doctorId)
        .eq('appointment_date', isoDate)
        .not('status', 'in', '("cancelled","no_show","rescheduled")'),
    ]);

  return computeSlotsFromScheduleWindows({
    schedules: (schedules ?? []) as ScheduleWindow[],
    bookedStartTimes: (booked ?? []).map((b) => String(b.start_time)),
    isoDate,
    isHolidayClosed: Boolean(holidays && holidays.length > 0),
    isDoctorOnLeave: Boolean(leaves && leaves.length > 0),
    now,
  });
}

export function canPatientCancelOnline(
  appointmentDate: string,
  startTime: string,
  minNoticeHours: number,
  now = new Date()
): { allowed: boolean; reason?: string } {
  const [y, m, d] = appointmentDate.split('-').map(Number);
  const [hh, mm] = normalizeHHMM(startTime).split(':').map(Number);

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
  id: string;
  patient_number: string;
  full_name: string;
  phone: string;
  email: string | null;
  match_reason: 'phone' | 'email' | 'national_id';
}

export async function findPotentialDuplicatePatients(
  supabase: SupabaseClient,
  input: { phone: string; email?: string | null; nationalIdOrPassport?: string | null }
): Promise<DuplicatePatientMatch[]> {
  const normPhone = normalizePhoneNumber(input.phone);
  const matches: DuplicatePatientMatch[] = [];
  const seenIds = new Set<string>();

  if (normPhone.length >= 6) {
    const { data: byPhone } = await supabase
      .from('patients')
      .select('id, patient_number, full_name, phone, email')
      .eq('phone_normalized', normPhone)
      .is('archived_at', null);

    for (const row of byPhone ?? []) {
      if (!seenIds.has(row.id)) {
        seenIds.add(row.id);
        matches.push({ ...row, match_reason: 'phone' });
      }
    }
  }

  if (input.email && input.email.trim().length > 3) {
    const { data: byEmail } = await supabase
      .from('patients')
      .select('id, patient_number, full_name, phone, email')
      .ilike('email', input.email.trim())
      .is('archived_at', null);

    for (const row of byEmail ?? []) {
      if (!seenIds.has(row.id)) {
        seenIds.add(row.id);
        matches.push({ ...row, match_reason: 'email' });
      }
    }
  }

  if (input.nationalIdOrPassport && input.nationalIdOrPassport.trim().length >= 5) {
    const { data: byDoc } = await supabase
      .from('patients')
      .select('id, patient_number, full_name, phone, email')
      .ilike('national_id_or_passport', input.nationalIdOrPassport.trim())
      .is('archived_at', null);

    for (const row of byDoc ?? []) {
      if (!seenIds.has(row.id)) {
        seenIds.add(row.id);
        matches.push({ ...row, match_reason: 'national_id' });
      }
    }
  }

  return matches;
}
