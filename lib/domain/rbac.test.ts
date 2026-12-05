import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PERMISSIONS,
  ROLE_DEFS,
  ROLE_PERMISSIONS_MAP,
  hasAnyPermission,
  hasPermission,
  type AuthenticatedUser,
} from '../auth/rbac';

function makeUser(roleCode: AuthenticatedUser['role_code']): AuthenticatedUser {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: `${roleCode}@promed.test`,
    full_name_en: roleCode,
    full_name_ar: roleCode,
    role_code: roleCode,
    branch_id: '22222222-2222-4222-8222-222222222222',
    doctor_id: roleCode === 'doctor' ? '33333333-3333-4333-8333-333333333333' : null,
    patient_id: roleCode === 'patient' ? '44444444-4444-4444-8444-444444444444' : null,
    mfa_enforced: roleCode !== 'patient',
    mfa_verified: true,
    aal: 'aal2',
    permissions: new Set(ROLE_PERMISSIONS_MAP[roleCode]),
  };
}

test('7 RBAC roles and 28 permissions enforce strict clinical/financial separation', () => {
  assert.equal(ROLE_DEFS.length, 7);
  assert.equal(ALL_PERMISSIONS.length, 28);

  const receptionist = makeUser('receptionist');
  const accountant = makeUser('accountant');
  const doctor = makeUser('doctor');
  const insurance = makeUser('insurance_coordinator');
  const patient = makeUser('patient');
  const superAdmin = makeUser('super_admin');

  // Receptionist handles front desk & invoicing, NEVER clinical EMR or attachments:read
  assert.equal(hasPermission(receptionist, 'appointments:write'), true);
  assert.equal(hasPermission(receptionist, 'emr:read'), false);
  assert.equal(hasPermission(receptionist, 'emr:write'), false);
  assert.equal(hasPermission(receptionist, 'attachments:read'), false);

  // Accountant handles reconciliation & refunds, NEVER clinical EMR or user admin
  assert.equal(hasPermission(accountant, 'billing:reconcile'), true);
  assert.equal(hasPermission(accountant, 'emr:read'), false);
  assert.equal(hasPermission(accountant, 'admin:users'), false);

  // Doctor reads/writes clinical EMR & orders, NEVER financial refunds or user admin
  assert.equal(hasPermission(doctor, 'emr:write'), true);
  assert.equal(hasPermission(doctor, 'prescriptions:write'), true);
  assert.equal(hasPermission(doctor, 'billing:refund'), false);

  // Insurance coordinator handles eligibility/GOP/claims/intl desk, NEVER clinical EMR notes
  assert.equal(hasPermission(insurance, 'insurance:write'), true);
  assert.equal(hasPermission(insurance, 'international:manage'), true);
  assert.equal(hasPermission(insurance, 'emr:read'), false);

  // Patient only holds self-service scope
  assert.equal(hasPermission(patient, 'patient_portal:self'), true);
  assert.equal(hasAnyPermission(patient, ['dashboard:view', 'patients:read', 'billing:write']), false);

  // Super Admin has full access across every permission
  assert.ok(ALL_PERMISSIONS.every((p) => hasPermission(superAdmin, p.code)));
});
