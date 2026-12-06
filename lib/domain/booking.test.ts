import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPatientCancelOnline,
  computeSlotsFromScheduleWindows,
  generateTimeSlotsFromWindow,
  normalizePhoneNumber,
} from './booking';

test('generateTimeSlotsFromWindow creates clean 30-minute slots and skips break windows', () => {
  const slots = generateTimeSlotsFromWindow('10:00', '12:30', 30, '11:00', '11:30');
  assert.equal(slots.length, 4);
  assert.deepEqual(slots[0], { startTime: '10:00', endTime: '10:30' });
  assert.deepEqual(slots[1], { startTime: '10:30', endTime: '11:00' });
  assert.deepEqual(slots[2], { startTime: '11:30', endTime: '12:00' });
  assert.deepEqual(slots[3], { startTime: '12:00', endTime: '12:30' });
});

test('computeSlotsFromScheduleWindows marks booked and past slots and blocks leaves/holidays', () => {
  const schedule = [{ start_time: '09:00:00', end_time: '12:00:00', slot_duration_minutes: 30 }];
  const fakeNow = new Date('2026-12-05T08:15:00Z'); // 10:15 Africa/Cairo

  // Same-day filtering: 09:00, 09:30, 10:00 are past; 11:00 is booked; 10:30 and 11:30 are available
  const todaySlots = computeSlotsFromScheduleWindows({
    schedules: schedule,
    bookedStartTimes: ['11:00:00'],
    isoDate: '2026-12-05',
    now: fakeNow,
  });
  assert.equal(todaySlots.find((s) => s.startTime === '09:30')?.reason, 'past');
  assert.equal(todaySlots.find((s) => s.startTime === '10:30')?.available, true);
  assert.equal(todaySlots.find((s) => s.startTime === '11:00')?.reason, 'booked');
  assert.equal(todaySlots.find((s) => s.startTime === '11:30')?.available, true);

  // Leave or branch holiday closes all slots cleanly
  assert.deepEqual(
    computeSlotsFromScheduleWindows({
      schedules: schedule,
      bookedStartTimes: [],
      isoDate: '2026-12-06',
      isDoctorOnLeave: true,
      now: fakeNow,
    }),
    []
  );
  assert.deepEqual(
    computeSlotsFromScheduleWindows({
      schedules: schedule,
      bookedStartTimes: [],
      isoDate: '2026-12-06',
      isHolidayClosed: true,
      now: fakeNow,
    }),
    []
  );
});

test('normalizePhoneNumber normalizes Egyptian local and international numbers consistently', () => {
  assert.equal(normalizePhoneNumber('010 9988 7766'), '201099887766');
  assert.equal(normalizePhoneNumber('+20 1099887766'), '201099887766');
  assert.equal(normalizePhoneNumber('0049 170 111 2233'), '491701112233');
});

test('cancellation policy enforces minimum notice hours', () => {
  const now = new Date('2026-12-10T08:00:00Z'); // 10:00 Cairo
  assert.equal(canPatientCancelOnline('2026-12-10', '14:00', 12, now).allowed, false);
  assert.equal(canPatientCancelOnline('2026-12-11', '14:00', 12, now).allowed, true);
});

test('every baseline specialty has a matching clinic duty slot and schedule for booking', async () => {
  const { BASELINE_SPECIALTIES, BASELINE_DOCTORS, BASELINE_DOCTOR_SCHEDULES } = await import('../public-data');
  const { getPreviewDoctorAvailableSlots, createPreviewAppointment, lookupPreviewAppointment } = await import('../preview-booking-store');

  assert.ok(BASELINE_SPECIALTIES.length >= 6);
  for (const spec of BASELINE_SPECIALTIES) {
    const matchingDocs = BASELINE_DOCTORS.filter((d) => d.specialty_id === spec.id);
    assert.ok(matchingDocs.length > 0, `Expected baseline duty slot for specialty ${spec.slug}`);
    assert.equal(matchingDocs[0].is_verified_profile, false);
    assert.ok(
      BASELINE_DOCTOR_SCHEDULES.some((s) => s.doctor_id === matchingDocs[0].id),
      `Expected weekly schedules for ${matchingDocs[0].id}`
    );
  }

  const entDoc = BASELINE_DOCTORS.find((d) => d.specialty_slug === 'ent');
  assert.ok(entDoc);

  // Monday 2027-02-01 is open; Friday 2027-02-05 is closed
  const fakeNow = new Date('2027-01-20T08:00:00Z');
  const mondaySlots = getPreviewDoctorAvailableSlots(entDoc.id, '2027-02-01', fakeNow);
  assert.equal(mondaySlots.length, 16);
  assert.ok(mondaySlots.every((s) => s.available));

  const fridaySlots = getPreviewDoctorAvailableSlots(entDoc.id, '2027-02-05', fakeNow);
  assert.equal(fridaySlots.length, 0);

  const booked = createPreviewAppointment({
    specialtyId: entDoc.specialty_id,
    doctorId: entDoc.id,
    appointmentDate: '2027-02-01',
    startTime: '11:00',
    patientName: 'Tariq Hassan',
    phoneNormalized: '201012345678',
  });
  assert.equal(booked.ok, true);
  if (booked.ok) {
    const afterSlots = getPreviewDoctorAvailableSlots(entDoc.id, '2027-02-01', fakeNow);
    assert.equal(afterSlots.find((s) => s.startTime === '11:00')?.available, false);
    const duplicate = createPreviewAppointment({
      specialtyId: entDoc.specialty_id,
      doctorId: entDoc.id,
      appointmentDate: '2027-02-01',
      startTime: '11:00',
      patientName: 'Another Patient',
      phoneNormalized: '201099998888',
    });
    assert.equal(duplicate.ok, false);
    const found = lookupPreviewAppointment(booked.record.referenceCode, '201012345678');
    assert.equal(found?.startTime, '11:00');
  }
});

test('baseline catalog seeder matches seed.sql schema invariants and degrades safely without server keys', async () => {
  const {
    BASELINE_CATALOG_SPECIALTIES,
    BASELINE_DUTY_SLOTS,
    BASELINE_ROLES,
    BASELINE_PERMISSIONS,
    BASELINE_BOOKING_SOURCES,
    BASELINE_APPOINTMENT_TYPES,
    ensureBaselineCatalogSeeded,
  } = await import('../supabase/bootstrap-catalog');
  const { BASELINE_SPECIALTIES, BASELINE_DOCTORS } = await import('../public-data');

  assert.equal(BASELINE_CATALOG_SPECIALTIES.length, BASELINE_SPECIALTIES.length);
  assert.equal(BASELINE_DUTY_SLOTS.length, BASELINE_DOCTORS.length);
  assert.equal(BASELINE_ROLES.length, 7);
  assert.equal(BASELINE_PERMISSIONS.length, 28);
  assert.ok(BASELINE_BOOKING_SOURCES.some((b) => b.code === 'online'));
  assert.ok(BASELINE_APPOINTMENT_TYPES.some((a) => a.code === 'new_consultation'));

  for (const spec of BASELINE_CATALOG_SPECIALTIES) {
    assert.ok(
      BASELINE_DUTY_SLOTS.some((slot) => slot.specialty_slug === spec.slug),
      `Missing baseline duty slot for ${spec.slug}`
    );
  }

  // Without SUPABASE_SECRET_KEY in unit test env, ensureBaselineCatalogSeeded safely returns false
  if (!process.env.SUPABASE_SECRET_KEY) {
    assert.equal(await ensureBaselineCatalogSeeded(), false);
  }
});

