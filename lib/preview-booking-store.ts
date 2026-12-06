import {
  canPatientCancelOnline,
  computeSlotsFromScheduleWindows,
  getDayOfWeekFromIsoDate,
  type TimeSlot,
} from './domain/booking';
import {
  BASELINE_DOCTOR_SCHEDULES,
  BASELINE_DOCTORS,
  BASELINE_SPECIALTIES,
} from './public-data';

export interface PreviewAppointmentRecord {
  referenceCode: string;
  doctorId: string;
  specialtyId: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: 'confirmed' | 'cancelled' | 'rescheduled';
  patientName: string;
  phoneNormalized: string;
  doctorEn: string;
  doctorAr: string;
  specialtyEn: string;
  specialtyAr: string;
}

interface PreviewStoreState {
  counter: number;
  byRef: Map<string, PreviewAppointmentRecord>;
}

const globalForPreview = globalThis as unknown as {
  __promedPreviewBookings?: PreviewStoreState;
};

function getStore(): PreviewStoreState {
  if (!globalForPreview.__promedPreviewBookings) {
    globalForPreview.__promedPreviewBookings = {
      counter: 90000,
      byRef: new Map(),
    };
  }
  return globalForPreview.__promedPreviewBookings;
}

export function findBaselineDoctor(doctorId: string) {
  return BASELINE_DOCTORS.find((d) => d.id === doctorId) ?? null;
}

export function getPreviewDoctorAvailableSlots(
  doctorId: string,
  isoDate: string,
  now = new Date()
): TimeSlot[] {
  const doc = findBaselineDoctor(doctorId);
  if (!doc) return [];

  const dayOfWeek = getDayOfWeekFromIsoDate(isoDate);
  const schedules = BASELINE_DOCTOR_SCHEDULES.filter(
    (s) => s.doctor_id === doctorId && s.day_of_week === dayOfWeek
  ).map((s) => ({
    start_time: s.start_time,
    end_time: s.end_time,
    slot_duration_minutes: s.slot_duration_minutes,
    break_start: s.break_start,
    break_end: s.break_end,
  }));

  const store = getStore();
  const bookedStartTimes: string[] = [];
  for (const appt of store.byRef.values()) {
    if (
      appt.doctorId === doctorId &&
      appt.appointmentDate === isoDate &&
      appt.status === 'confirmed'
    ) {
      bookedStartTimes.push(appt.startTime);
    }
  }

  return computeSlotsFromScheduleWindows({
    schedules,
    bookedStartTimes,
    isoDate,
    now,
  });
}

export function createPreviewAppointment(input: {
  specialtyId: string;
  doctorId: string;
  appointmentDate: string;
  startTime: string;
  patientName: string;
  phoneNormalized: string;
}):
  | { ok: true; record: PreviewAppointmentRecord }
  | { ok: false; status: number; error: string } {
  const doctor = BASELINE_DOCTORS.find(
    (d) => d.id === input.doctorId && d.specialty_id === input.specialtyId
  );
  const specialty = BASELINE_SPECIALTIES.find((s) => s.id === input.specialtyId);
  if (!doctor || !specialty) {
    return { ok: false, status: 404, error: 'Selected doctor or specialty is unavailable.' };
  }

  const slots = getPreviewDoctorAvailableSlots(doctor.id, input.appointmentDate);
  const matchingSlot = slots.find((s) => s.startTime === input.startTime);
  if (!matchingSlot || !matchingSlot.available) {
    return { ok: false, status: 409, error: 'Selected time slot is no longer available.' };
  }

  const store = getStore();
  store.counter += 1;
  const year = new Date().getUTCFullYear();
  const referenceCode = `PRM-${year}-${String(store.counter).padStart(5, '0')}`;

  const record: PreviewAppointmentRecord = {
    referenceCode,
    doctorId: doctor.id,
    specialtyId: specialty.id,
    appointmentDate: input.appointmentDate,
    startTime: matchingSlot.startTime,
    endTime: matchingSlot.endTime,
    status: 'confirmed',
    patientName: input.patientName.trim(),
    phoneNormalized: input.phoneNormalized,
    doctorEn: doctor.display_name_en,
    doctorAr: doctor.display_name_ar,
    specialtyEn: specialty.name_en,
    specialtyAr: specialty.name_ar,
  };
  store.byRef.set(referenceCode, record);
  return { ok: true, record };
}

export function lookupPreviewAppointment(
  referenceCode: string,
  phoneNormalized: string
): PreviewAppointmentRecord | null {
  const appt = getStore().byRef.get(referenceCode.trim().toUpperCase());
  if (!appt || appt.phoneNormalized !== phoneNormalized) return null;
  return appt;
}

export function updatePreviewAppointment(input: {
  referenceCode: string;
  phoneNormalized: string;
  action: 'cancel' | 'reschedule';
  newDate?: string;
  newStartTime?: string;
}):
  | {
      ok: true;
      payload: {
        referenceCode: string;
        previousReferenceCode?: string;
        appointmentDate?: string;
        startTime?: string;
        endTime?: string;
        status: string;
      };
    }
  | { ok: false; status: number; error: string } {
  const store = getStore();
  const appt = store.byRef.get(input.referenceCode.trim().toUpperCase());
  if (!appt || appt.phoneNormalized !== input.phoneNormalized) {
    return { ok: false, status: 404, error: 'Appointment not found.' };
  }
  if (appt.status !== 'confirmed') {
    return {
      ok: false,
      status: 400,
      error: `Appointment cannot be modified when status is ${appt.status}.`,
    };
  }

  const policy = canPatientCancelOnline(appt.appointmentDate, appt.startTime, 12);
  if (!policy.allowed) {
    return {
      ok: false,
      status: 400,
      error: 'Online changes require at least 12 hours notice. Please call clinic reception.',
    };
  }

  if (input.action === 'cancel') {
    appt.status = 'cancelled';
    return {
      ok: true,
      payload: { referenceCode: appt.referenceCode, status: 'cancelled' },
    };
  }

  if (!input.newDate || !input.newStartTime) {
    return {
      ok: false,
      status: 400,
      error: 'newDate and newStartTime are required to reschedule.',
    };
  }

  const slots = getPreviewDoctorAvailableSlots(appt.doctorId, input.newDate);
  const chosen = slots.find((s) => s.startTime === input.newStartTime);
  if (!chosen || !chosen.available) {
    return { ok: false, status: 409, error: 'Requested new time slot is unavailable.' };
  }

  appt.status = 'rescheduled';
  store.counter += 1;
  const year = new Date().getUTCFullYear();
  const newRef = `PRM-${year}-${String(store.counter).padStart(5, '0')}`;
  const updated: PreviewAppointmentRecord = {
    ...appt,
    referenceCode: newRef,
    appointmentDate: input.newDate,
    startTime: chosen.startTime,
    endTime: chosen.endTime,
    status: 'confirmed',
  };
  store.byRef.set(newRef, updated);

  return {
    ok: true,
    payload: {
      referenceCode: newRef,
      previousReferenceCode: appt.referenceCode,
      appointmentDate: input.newDate,
      startTime: chosen.startTime,
      endTime: chosen.endTime,
      status: 'confirmed',
    },
  };
}
