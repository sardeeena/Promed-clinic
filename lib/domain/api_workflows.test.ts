import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsolatedMemoryDb, withTransaction } from '../db/connection';
import { hashPassword, verifyPassword, signSessionToken, verifySessionToken, generateTotpSecret, generateTotpCode, verifyTotpCode } from '../auth/crypto';
import { canDoctorAccessPatient, canAccessPatientAttachment, hasPermission, type AuthenticatedUser } from '../auth/rbac';
import { computeInvoiceTotals, resolveInvoiceStatus, computeDailyCashClosing } from './finance';
import { canTransitionClaimStatus, evaluateCoverageEligibility, computeInsurerAndPatientShares } from './insurance';
import { recordAuditLog } from '../audit';

test('end-to-end clinic workflow: auth, TOTP MFA, booking, EMR addendum, finance closing, insurance claim, and audit trail', () => {
  const db = createIsolatedMemoryDb();
  const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
  const adminRole = db.prepare("SELECT id FROM roles WHERE code = 'super_admin'").get() as { id: number };
  const docRole = db.prepare("SELECT id FROM roles WHERE code = 'doctor'").get() as { id: number };
  const recRole = db.prepare("SELECT id FROM roles WHERE code = 'receptionist'").get() as { id: number };

  // 1. Password hashing + Session signing + TOTP MFA
  const pwHash = hashPassword('StrongClinic#2027');
  assert.equal(verifyPassword('StrongClinic#2027', pwHash), true);
  assert.equal(verifyPassword('WrongPassword', pwHash), false);

  const adminRes = db
    .prepare(
      `INSERT INTO users (branch_id, role_id, email, full_name_en, full_name_ar, password_hash)
       VALUES (?, ?, 'director@promedclinics.com', 'Clinic Director', 'مدير العيادة', ?)`
    )
    .run(branch.id, adminRole.id, pwHash);
  const adminId = Number(adminRes.lastInsertRowid);

  const token = signSessionToken({ uid: adminId, email: 'director@promedclinics.com', role: 'super_admin' });
  const verifiedToken = verifySessionToken(token);
  assert.ok(verifiedToken && verifiedToken.uid === adminId);

  const secret = generateTotpSecret();
  const totp = generateTotpCode(secret);
  assert.equal(verifyTotpCode(secret, totp), true);

  // 2. Doctor scoping + Receptionist clinical privacy enforcement
  const doc1 = db.prepare('SELECT id, specialty_id FROM doctors ORDER BY id ASC LIMIT 1').get() as { id: number; specialty_id: number };
  const doc2 = db.prepare('SELECT id, specialty_id FROM doctors ORDER BY id DESC LIMIT 1').get() as { id: number; specialty_id: number };

  const docUserRes = db
    .prepare(
      `INSERT INTO users (branch_id, role_id, email, full_name_en, full_name_ar, password_hash)
       VALUES (?, ?, 'ent@promedclinics.com', 'Duty ENT', 'طبيب أنف وأذن', ?)`
    )
    .run(branch.id, docRole.id, pwHash);
  const docUserId = Number(docUserRes.lastInsertRowid);
  db.prepare('UPDATE doctors SET user_id = ? WHERE id = ?').run(docUserId, doc1.id);

  const pat1 = Number(
    db
      .prepare(
        `INSERT INTO patients (patient_number, branch_id, full_name, phone, phone_normalized, is_international, nationality)
         VALUES ('PRM-P-00001', ?, 'Lukas Weber', '+491701112233', '491701112233', 1, 'German')`
      )
      .run(branch.id).lastInsertRowid
  );
  const pat2 = Number(
    db
      .prepare(
        `INSERT INTO patients (patient_number, branch_id, full_name, phone, phone_normalized)
         VALUES ('PRM-P-00002', ?, 'Mona Adel', '01011223344', '201011223344')`
      )
      .run(branch.id).lastInsertRowid
  );

  const appt1 = Number(
    db
      .prepare(
        `INSERT INTO appointments (reference_code, branch_id, patient_id, doctor_id, specialty_id, appointment_date, start_time, end_time, status)
         VALUES ('PRM-2027-1001', ?, ?, ?, ?, '2027-02-01', '10:00', '10:30', 'confirmed')`
      )
      .run(branch.id, pat1, doc1.id, doc1.specialty_id).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO appointments (reference_code, branch_id, patient_id, doctor_id, specialty_id, appointment_date, start_time, end_time, status)
     VALUES ('PRM-2027-1002', ?, ?, ?, ?, '2027-02-01', '11:00', '11:30', 'confirmed')`
  ).run(branch.id, pat2, doc2.id, doc2.specialty_id);

  const docAuth: AuthenticatedUser = {
    id: docUserId,
    email: 'ent@promedclinics.com',
    full_name_en: 'Duty ENT',
    full_name_ar: 'طبيب',
    role_code: 'doctor',
    branch_id: branch.id,
    doctor_id: doc1.id,
    patient_id: null,
    permissions: new Set(['emr:read', 'emr:write', 'attachments:read']),
  };
  assert.equal(canDoctorAccessPatient(db, docAuth, pat1), true);
  assert.equal(canDoctorAccessPatient(db, docAuth, pat2), false);

  const recAuth: AuthenticatedUser = {
    id: 999,
    email: 'rec@promedclinics.com',
    full_name_en: 'Front Desk',
    full_name_ar: 'الاستقبال',
    role_code: 'receptionist',
    branch_id: branch.id,
    doctor_id: null,
    patient_id: null,
    permissions: new Set(['patients:read', 'patients:write']),
  };
  assert.equal(hasPermission(recAuth, 'emr:read'), false);
  assert.equal(canAccessPatientAttachment(db, recAuth, pat1, 'insurance_card'), false);
  assert.equal(canAccessPatientAttachment(db, recAuth, pat1, 'clinical_report'), false);

  const insAuth: AuthenticatedUser = {
    id: 998,
    email: 'ins@promedclinics.com',
    full_name_en: 'Ins Coordinator',
    full_name_ar: 'منسق التأمين',
    role_code: 'insurance_coordinator',
    branch_id: branch.id,
    doctor_id: null,
    patient_id: null,
    permissions: new Set(['insurance:read', 'insurance:write', 'attachments:read']),
  };
  assert.equal(canAccessPatientAttachment(db, insAuth, pat1, 'insurance_card'), true);

  // 3. EMR Encounter + Immutable Addendum
  const encId = Number(
    db
      .prepare(
        `INSERT INTO encounters (appointment_id, patient_id, doctor_id, encounter_date, chief_complaint, clinical_notes, status, signed_at, signed_by)
         VALUES (?, ?, ?, datetime('now'), 'Post-diving ear fullness', 'Mild barotrauma noted', 'signed', datetime('now'), ?)`
      )
      .run(appt1, pat1, doc1.id, docUserId).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO encounter_addenda (encounter_id, author_id, reason, addendum_text)
     VALUES (?, ?, 'Patient follow-up note', 'Advised no flying for 48 hours')`
  ).run(encId, docUserId);
  db.prepare("UPDATE encounters SET status = 'amended' WHERE id = ?").run(encId);

  // 4. Insurance policy (unverified -> verified -> GOP -> direct billing split -> claim pipeline)
  const provId = Number(
    db
      .prepare(
        `INSERT INTO insurance_providers (name, billing_mode, approval_status, publicly_listed)
         VALUES ('Sample Int Travel Insurer', 'direct_billing', 'approved', 1)`
      )
      .run().lastInsertRowid
  );
  const policyId = Number(
    db
      .prepare(
        `INSERT INTO patient_policies (patient_id, provider_id, policy_number, policyholder_name, patient_share_pct, deductible_piastres, coverage_verified)
         VALUES (?, ?, 'TRV-99881', 'Lukas Weber', 20, 10000, 0)`
      )
      .run(pat1, provId).lastInsertRowid
  );

  // Before verification: card upload alone gives 0 insurer portion
  const unverifiedEval = evaluateCoverageEligibility({
    hasCardUpload: true,
    providerApprovalStatus: 'approved',
    billingMode: 'direct_billing',
    latestEligibilityIsEligible: null,
    requiresPreauth: true,
    authorisationStatus: null,
  });
  assert.equal(unverifiedEval.coveredForDirectBilling, false);

  // After explicit eligibility verification + GOP approval
  db.prepare(
    `INSERT INTO eligibility_checks (patient_policy_id, verification_date, verification_method, verified_by, reference_number, is_eligible)
     VALUES (?, datetime('now'), 'written_confirmation', ?, 'ELIG-771', 1)`
  ).run(policyId, adminId);

  const verifiedEval = evaluateCoverageEligibility({
    hasCardUpload: true,
    providerApprovalStatus: 'approved',
    billingMode: 'direct_billing',
    latestEligibilityIsEligible: true,
    requiresPreauth: true,
    authorisationStatus: 'approved',
  });
  assert.equal(verifiedEval.coveredForDirectBilling, true);

  const totals = computeInvoiceTotals([{ quantity: 1, unitPricePiastres: 110000 }], 0, 0); // 1100 EGP
  const shares = computeInsurerAndPatientShares({
    totalPiastres: totals.totalPiastres,
    patientSharePct: 20,
    deductiblePiastres: 10000, // 100 EGP
    coverageLimitPiastres: null,
    isCoveredForDirectBilling: true,
  });
  assert.equal(shares.insurerPortionPiastres, 80000); // 80% of (1100 - 100) = 800 EGP
  assert.equal(shares.patientPortionPiastres, 30000); // 100 + 200 = 300 EGP

  // 5. Invoice payment + cash closing + claim lifecycle + audit log
  withTransaction(db, () => {
    const invId = Number(
      db
        .prepare(
          `INSERT INTO invoices (invoice_number, branch_id, patient_id, appointment_id, encounter_id, patient_policy_id, currency, subtotal_piastres, total_piastres, insurer_portion_piastres, patient_portion_piastres, paid_piastres, status, issued_by)
           VALUES ('INV-2027-00001', ?, ?, ?, ?, ?, 'EGP', ?, ?, ?, ?, ?, 'partially_paid', ?)`
        )
        .run(
          branch.id,
          pat1,
          appt1,
          encId,
          policyId,
          totals.totalPiastres,
          totals.totalPiastres,
          shares.insurerPortionPiastres,
          shares.patientPortionPiastres,
          shares.patientPortionPiastres,
          adminId
        ).lastInsertRowid
    );
    assert.equal(resolveInvoiceStatus(110000, 30000, 0), 'partially_paid');
    assert.equal(resolveInvoiceStatus(110000, 110000, 0), 'paid');

    const claimId = Number(
      db
        .prepare(
          `INSERT INTO claims (claim_number, invoice_id, patient_id, provider_id, patient_policy_id, status, claimed_amount_piastres, currency, created_by)
           VALUES ('CLM-2027-00001', ?, ?, ?, ?, 'ready_for_submission', ?, 'EGP', ?)`
        )
        .run(invId, pat1, provId, policyId, shares.insurerPortionPiastres, adminId).lastInsertRowid
    );

    assert.equal(canTransitionClaimStatus('ready_for_submission', 'submitted'), true);
    assert.equal(canTransitionClaimStatus('submitted', 'rejected'), true);
    assert.equal(canTransitionClaimStatus('rejected', 'submitted'), true);

    recordAuditLog(db, {
      user: { id: adminId, email: 'director@promedclinics.com', role_code: 'super_admin' } as AuthenticatedUser,
      action: 'CLAIM_SUBMITTED',
      entityType: 'claim',
      entityId: claimId,
      summary: 'Submitted claim CLM-2027-00001',
    });
  });

  const closing = computeDailyCashClosing({
    cashCollectedPiastres: 30000,
    cardCollectedPiastres: 0,
    cashRefundedPiastres: 0,
    cashExpensesPiastres: 5000,
    actualCountedCashPiastres: 25000,
  });
  assert.equal(closing.expectedCashDrawerPiastres, 25000);
  assert.equal(closing.variancePiastres, 0);

  const auditCount = (db.prepare('SELECT COUNT(*) as cnt FROM audit_logs').get() as { cnt: number }).cnt;
  assert.ok(auditCount >= 1);
});
