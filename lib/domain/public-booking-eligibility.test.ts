import test from 'node:test';
import assert from 'node:assert/strict';
import { isPubliclyBookableDoctor } from './public-booking-eligibility';

test('public booking requires active, verified, publicly listed doctor', () => {
  assert.equal(
    isPubliclyBookableDoctor({
      is_active: true,
      is_verified_profile: true,
      is_publicly_listed: true,
    }),
    true
  );
});

test('unverified, inactive, or hidden doctors are never publicly bookable', () => {
  const valid = {
    is_active: true,
    is_verified_profile: true,
    is_publicly_listed: true,
  };
  assert.equal(isPubliclyBookableDoctor({ ...valid, is_verified_profile: false }), false);
  assert.equal(isPubliclyBookableDoctor({ ...valid, is_active: false }), false);
  assert.equal(isPubliclyBookableDoctor({ ...valid, is_publicly_listed: false }), false);
  assert.equal(isPubliclyBookableDoctor(null), false);
  assert.equal(isPubliclyBookableDoctor(undefined), false);
});
