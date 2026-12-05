import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsolatedMemoryDb } from '../db/connection';
import {
  canPatientCancelOnline,
  findPotentialDuplicatePatients,
  generateTimeSlotsFromWindow,
  getDoctorAvailableSlots,
  normalizePhoneNumber,
} from './booking';

test('generateTimeSlotsFromWindow creates clean 30-minute slots', () => {
  const slots = generateTimeSlotsFromWindow('10:00', '12:00', 30);
  assert.equal(slots.length, 4);
  assert.deepEqual(slots[0], { startTime: '10:00', endTime: '10:30' });
  assert.deepEqual(slots[3], { startTime: '11:30', endTime: '12:00' });
});

test('double booking at database level is blocked while cancelled slots reopen', () => {
  const db = createIsolatedMemoryDb();
  const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
  const doc = db
    .prepare('SELECT id, specialty_id FROM doctors LIMIT 1')
    .get() as { id: number; specialty_id: number };

  const patRes = db
    .prepare(
      `INSERT INTO patients (patient_number, branch_id, full_name, phone, phone_normalized)
       VALUES ('PRM-P-0001', ?, 'Test Patient', '01012345678', '201012345678')`
    )
    .run(branch.id);
  const patientId = Number(patRes.lastInsertRowid);

  // Pick a future Saturday (day_of_week = 6)
  const testDate = '2027-01-02'; // Saturday
  const fakeNow = new Date('2026-12-05T10:00:00Z');
  const slotsBefore = getDoctorAvailableSlots(db, doc.id, testDate, fakeNow);
  assert.ok(slotsBefore.some((s) => s.startTime === '11:00' && s.available));

  db.prepare(
    `INSERT INTO appointments (reference_code, branch_id, patient_id, doctor_id, specialty_id, appointment_date, start_time, end_time, status)
     VALUES ('PRM-2027-0001', ?, ?, ?, ?, ?, '11:00', '11:30', 'confirmed')`
  ).run(branch.id, patientId, doc.id, doc.specialty_id, testDate);

  // Concurrent second booking for same doctor/date/time must throw SQLite UNIQUE error
  assert.throws(() => {
    db.prepare(
      `INSERT INTO appointments (reference_code, branch_id, patient_id, doctor_id, specialty_id, appointment_date, start_time, end_time, status)
       VALUES ('PRM-2027-0002', ?, ?, ?, ?, ?, '11:00', '11:30', 'requested')`
    ).run(branch.id, patientId, doc.id, doc.specialty_id, testDate);
  });

  const slotsDuring = getDoctorAvailableSlots(db, doc.id, testDate, fakeNow);
  const bookedSlot = slotsDuring.find((s) => s.startTime === '11:00');
  assert.equal(bookedSlot?.available, false);
  assert.equal(bookedSlot?.reason, 'booked');

  // Cancel appointment -> slot reopens and can be rebooked
  db.prepare("UPDATE appointments SET status = 'cancelled' WHERE reference_code = 'PRM-2027-0001'").run();
  const slotsAfterCancel = getDoctorAvailableSlots(db, doc.id, testDate, fakeNow);
  assert.equal(slotsAfterCancel.find((s) => s.startTime === '11:00')?.available, true);
});

test('doctor leave blocks availability on leave dates', () => {
  const db = createIsolatedMemoryDb();
  const doc = db.prepare('SELECT id FROM doctors LIMIT 1').get() as { id: number };
  const testDate = '2027-01-02';
  const fakeNow = new Date('2026-12-05T10:00:00Z');

  db.prepare(
    `INSERT INTO doctor_leaves (doctor_id, start_date, end_date, reason)
     VALUES (?, ?, ?, 'Annual Leave')`
  ).run(doc.id, testDate, testDate);

  const slots = getDoctorAvailableSlots(db, doc.id, testDate, fakeNow);
  assert.equal(slots.length, 0);
});

test('duplicate patient detection catches matching normalized phone or email', () => {
  const db = createIsolatedMemoryDb();
  const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
  db.prepare(
    `INSERT INTO patients (patient_number, branch_id, full_name, phone, phone_normalized, email)
     VALUES ('PRM-P-0100', ?, 'Ahmed Hassan', '010 9988 7766', ?, 'ahmed@example.com')`
  ).run(branch.id, normalizePhoneNumber('010 9988 7766'));

  const byPhone = findPotentialDuplicatePatients(db, { phone: '+20 1099887766' });
  assert.equal(byPhone.length, 1);
  assert.equal(byPhone[0].match_reason, 'phone');

  const byEmail = findPotentialDuplicatePatients(db, { phone: '01100000000', email: 'AHMED@EXAMPLE.COM' });
  assert.equal(byEmail.length, 1);
  assert.equal(byEmail[0].match_reason, 'email');
});

test('cancellation policy enforces minimum notice hours', () => {
  const now = new Date('2026-12-10T08:00:00Z'); // 10:00 Cairo
  assert.equal(canPatientCancelOnline('2026-12-10', '14:00', 12, now).allowed, false);
  assert.equal(canPatientCancelOnline('2026-12-11', '14:00', 12, now).allowed, true);
});
