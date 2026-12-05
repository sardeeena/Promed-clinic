import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { computeDailyCashClosing, computeInvoiceTotals, resolveInvoiceStatus } from './finance';
import {
  canTransitionClaimStatus,
  computeInsurerAndPatientShares,
  evaluateCoverageEligibility,
} from './insurance';

async function bootPglite(): Promise<PGlite> {
  const pg = new PGlite();
  const root = process.cwd();
  await pg.exec(fs.readFileSync(path.join(root, 'supabase/tests/pglite_bootstrap.sql'), 'utf8'));
  const migrations = fs
    .readdirSync(path.join(root, 'supabase/migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const m of migrations) {
    await pg.exec(fs.readFileSync(path.join(root, 'supabase/migrations', m), 'utf8'));
  }
  await pg.exec(fs.readFileSync(path.join(root, 'supabase/seed.sql'), 'utf8'));
  return pg;
}

test('end-to-end clinic workflow on PostgreSQL: bootstrap, booking, EMR addendum, finance closing, insurance claim & audit', async () => {
  const pg = await bootPglite();
  const branchId = (await pg.query<{ id: string }>('SELECT id FROM public.branches LIMIT 1')).rows[0].id;
  const doc = (await pg.query<{ id: string; specialty_id: string }>('SELECT id, specialty_id FROM public.doctors LIMIT 1')).rows[0];
  const adminUuid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  await pg.query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [adminUuid, 'director@promedclinics.com']);
  await pg.query('SELECT public.claim_first_super_admin($1, $2, $3, $4, $5)', [
    adminUuid,
    branchId,
    'director@promedclinics.com',
    'Clinic Director',
    'مدير العيادة',
  ]);

  // 1. Atomic booking + EMR encounter + immutable amendment
  const booked = await pg.query<{ book_appointment_atomic: { appointmentId: string; patientId: string } }>(
    `SELECT public.book_appointment_atomic(
       $1::uuid, $2::uuid, $3::uuid, '2027-02-01'::date, '10:00'::time, '10:30'::time,
       'online', 'confirmed', NULL, 'Lukas Weber', '+491701112233', '491701112233', 'lukas@example.com', 'en', 'Post-diving ear fullness'
     )`,
    [branchId, doc.id, doc.specialty_id]
  );
  const patientId = booked.rows[0].book_appointment_atomic.patientId;
  const appointmentId = booked.rows[0].book_appointment_atomic.appointmentId;

  const encId = (
    await pg.query<{ id: string }>(
      `INSERT INTO public.clinical_encounters (appointment_id, patient_id, doctor_id, chief_complaint, clinical_notes, status, signed_at, signed_by)
       VALUES ($1, $2, $3, 'Post-diving ear fullness', 'Mild barotrauma noted', 'signed', NOW(), $4)
       RETURNING id`,
      [appointmentId, patientId, doc.id, adminUuid]
    )
  ).rows[0].id;

  await pg.query(
    `INSERT INTO public.clinical_record_amendments (encounter_id, author_profile_id, reason, amendment_text)
     VALUES ($1, $2, 'Follow-up advice', 'Advised no flying for 48 hours')`,
    [encId, adminUuid]
  );
  const encAfter = await pg.query<{ status: string }>('SELECT status FROM public.clinical_encounters WHERE id = $1', [encId]);
  assert.equal(encAfter.rows[0].status, 'amended');

  // 2. Insurance verification + GOP + share calculation + claim transition
  const providerId = (
    await pg.query<{ id: string }>(
      `INSERT INTO public.insurance_providers (name_en, name_ar, billing_mode, approval_status, publicly_listed)
       VALUES ('Sample Travel Insurer', 'شركة تأمين سياحي', 'direct_billing', 'approved', TRUE) RETURNING id`
    )
  ).rows[0].id;

  const policyId = (
    await pg.query<{ id: string }>(
      `INSERT INTO public.patient_insurance_policies (patient_id, provider_id, policy_number, policyholder_name, patient_share_pct, deductible_piastres, coverage_verified)
       VALUES ($1, $2, 'TRV-99881', 'Lukas Weber', 20, 10000, FALSE) RETURNING id`,
      [patientId, providerId]
    )
  ).rows[0].id;

  assert.equal(
    evaluateCoverageEligibility({
      hasCardUpload: true,
      providerApprovalStatus: 'approved',
      billingMode: 'direct_billing',
      latestEligibilityIsEligible: null,
      requiresPreauth: true,
      authorisationStatus: null,
    }).coveredForDirectBilling,
    false
  );

  await pg.query(
    `INSERT INTO public.eligibility_checks (patient_policy_id, verification_method, verified_by, reference_number, is_eligible)
     VALUES ($1, 'written_confirmation', $2, 'ELIG-771', TRUE)`,
    [policyId, adminUuid]
  );

  const verified = evaluateCoverageEligibility({
    hasCardUpload: true,
    providerApprovalStatus: 'approved',
    billingMode: 'direct_billing',
    latestEligibilityIsEligible: true,
    requiresPreauth: true,
    authorisationStatus: 'approved',
  });
  assert.equal(verified.coveredForDirectBilling, true);

  const totals = computeInvoiceTotals([{ quantity: 1, unitPricePiastres: 110000 }], 0, 0);
  const shares = computeInsurerAndPatientShares({
    totalPiastres: totals.totalPiastres,
    patientSharePct: 20,
    deductiblePiastres: 10000,
    coverageLimitPiastres: null,
    isCoveredForDirectBilling: true,
  });
  assert.equal(shares.insurerPortionPiastres, 80000);
  assert.equal(shares.patientPortionPiastres, 30000);

  // 3. Atomic invoice + payment + cash closing + claim + audit log
  const invRes = await pg.query<{ create_invoice_atomic: { invoiceId: string } }>(
    `SELECT public.create_invoice_atomic($1::uuid, $2::uuid, $3::uuid, 'EGP', 0, 0, $4::bigint, $5::jsonb, $6::uuid)`,
    [
      branchId,
      patientId,
      appointmentId,
      shares.insurerPortionPiastres,
      JSON.stringify([{ descriptionEn: 'ENT Consultation', descriptionAr: 'كشف أنف وأذن', quantity: 1, unitPricePiastres: 110000 }]),
      adminUuid,
    ]
  );
  const invoiceId = invRes.rows[0].create_invoice_atomic.invoiceId;
  await pg.query(`SELECT public.record_payment_atomic($1::uuid, 'patient', 'cash', 30000, 'Patient co-pay + deductible', $2::uuid)`, [
    invoiceId,
    adminUuid,
  ]);
  assert.equal(resolveInvoiceStatus(110000, 30000, 0), 'partially_paid');

  await pg.query(
    `INSERT INTO public.insurance_claims (claim_number, invoice_id, patient_id, provider_id, patient_policy_id, status, claimed_amount_piastres, currency, created_by)
     VALUES ('CLM-2027-00001', $1, $2, $3, $4, 'ready_for_submission', $5, 'EGP', $6)`,
    [invoiceId, patientId, providerId, policyId, shares.insurerPortionPiastres, adminUuid]
  );
  assert.equal(canTransitionClaimStatus('ready_for_submission', 'submitted'), true);
  assert.equal(canTransitionClaimStatus('submitted', 'rejected'), true);
  assert.equal(canTransitionClaimStatus('rejected', 'submitted'), true);

  const closing = computeDailyCashClosing({
    cashCollectedPiastres: 30000,
    cardCollectedPiastres: 0,
    cashRefundedPiastres: 0,
    cashExpensesPiastres: 5000,
    actualCountedCashPiastres: 25000,
  });
  assert.equal(closing.expectedCashDrawerPiastres, 25000);
  assert.equal(closing.variancePiastres, 0);

  await pg.query(
    `INSERT INTO public.audit_logs (actor_profile_id, actor_role_code, action, entity_type, summary)
     VALUES ($1, 'super_admin', 'CLAIM_SUBMITTED', 'insurance_claim', 'Submitted claim CLM-2027-00001')`,
    [adminUuid]
  );
  const auditCount = (await pg.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM public.audit_logs')).rows[0].cnt;
  assert.ok(Number(auditCount) >= 1);

  await pg.close();
});
