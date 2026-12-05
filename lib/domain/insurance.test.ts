import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLAIM_STATUSES,
  canTransitionClaimStatus,
  computeInsurerAndPatientShares,
  evaluateCoverageEligibility,
} from './insurance';

test('uploaded card alone never automatically approves coverage', () => {
  const result = evaluateCoverageEligibility({
    hasCardUpload: true,
    providerApprovalStatus: 'approved',
    billingMode: 'direct_billing',
    latestEligibilityIsEligible: null,
    requiresPreauth: false,
    authorisationStatus: null,
  });
  assert.equal(result.coveredForDirectBilling, false);
  assert.equal(result.reimbursementEligibleOnly, false);
});

test('unapproved provider falls back to reimbursement only even when eligible', () => {
  const result = evaluateCoverageEligibility({
    hasCardUpload: true,
    providerApprovalStatus: 'pending_approval',
    billingMode: 'both',
    latestEligibilityIsEligible: true,
    requiresPreauth: false,
    authorisationStatus: null,
  });
  assert.equal(result.coveredForDirectBilling, false);
  assert.equal(result.reimbursementEligibleOnly, true);
});

test('direct billing requires pre-auth approval when plan requires preauth', () => {
  const blocked = evaluateCoverageEligibility({
    hasCardUpload: true,
    providerApprovalStatus: 'approved',
    billingMode: 'direct_billing',
    latestEligibilityIsEligible: true,
    requiresPreauth: true,
    authorisationStatus: 'pending',
  });
  assert.equal(blocked.coveredForDirectBilling, false);

  const allowed = evaluateCoverageEligibility({
    hasCardUpload: true,
    providerApprovalStatus: 'approved',
    billingMode: 'direct_billing',
    latestEligibilityIsEligible: true,
    requiresPreauth: true,
    authorisationStatus: 'approved',
  });
  assert.equal(allowed.coveredForDirectBilling, true);
});

test('claim status transitions enforce PostgreSQL 8-state workflow rules', () => {
  assert.equal(CLAIM_STATUSES.length, 8);
  assert.equal(canTransitionClaimStatus('draft', 'ready_for_submission'), true);
  assert.equal(canTransitionClaimStatus('ready_for_submission', 'submitted'), true);
  assert.equal(canTransitionClaimStatus('submitted', 'rejected'), true);
  assert.equal(canTransitionClaimStatus('rejected', 'submitted'), true); // resubmission
  assert.equal(canTransitionClaimStatus('approved', 'paid'), true);
  assert.equal(canTransitionClaimStatus('paid', 'draft'), false);
});

test('insurer and patient share breakdown handles deductible, co-pay, and limit', () => {
  const shares = computeInsurerAndPatientShares({
    totalPiastres: 100000, // 1000 EGP
    patientSharePct: 20,
    deductiblePiastres: 10000, // 100 EGP
    coverageLimitPiastres: null,
    isCoveredForDirectBilling: true,
  });
  // After 100 EGP deductible -> 900 EGP. 20% patient co-pay = 180 EGP. Insurer = 720 EGP, Patient = 280 EGP.
  assert.equal(shares.insurerPortionPiastres, 72000);
  assert.equal(shares.patientPortionPiastres, 28000);
});
