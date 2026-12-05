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
