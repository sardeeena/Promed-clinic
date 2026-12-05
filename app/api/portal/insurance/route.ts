import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, withTransaction } from '@/lib/db/connection';
import { authenticateRequest, hasAnyPermission, hasPermission } from '@/lib/auth/rbac';
import { canTransitionClaimStatus, type ClaimStatus } from '@/lib/domain/insurance';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasAnyPermission(user, ['insurance:read', 'international:manage'])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const providers = db.prepare('SELECT * FROM insurance_providers ORDER BY name ASC').all();
  const plans = db.prepare('SELECT * FROM insurance_plans ORDER BY provider_id, plan_name').all();
  const policies = db
    .prepare(
      `SELECT pp.*, p.patient_number, p.full_name as patient_name, ip.name as provider_name, ip.approval_status as provider_approval_status,
              (SELECT is_eligible FROM eligibility_checks ec WHERE ec.patient_policy_id = pp.id ORDER BY ec.id DESC LIMIT 1) as latest_eligible,
              (SELECT verification_date FROM eligibility_checks ec WHERE ec.patient_policy_id = pp.id ORDER BY ec.id DESC LIMIT 1) as latest_verification_date
       FROM patient_policies pp
       JOIN patients p ON p.id = pp.patient_id
       JOIN insurance_providers ip ON ip.id = pp.provider_id
       ORDER BY pp.created_at DESC`
    )
    .all();

  const eligibilityChecks = db
    .prepare(
      `SELECT ec.*, u.full_name_en as verified_by_name
       FROM eligibility_checks ec
       JOIN users u ON u.id = ec.verified_by
       ORDER BY ec.created_at DESC LIMIT 100`
    )
    .all();

  const authorisations = db
    .prepare(
      `SELECT a.*, g.gop_reference, g.guaranteed_amount_piastres, g.issue_date as gop_issue_date, g.expiry_date as gop_expiry_date
       FROM authorisations a
       LEFT JOIN gop_records g ON g.authorisation_id = a.id
       ORDER BY a.created_at DESC LIMIT 100`
    )
    .all();

  const claims = db
    .prepare(
      `SELECT c.*, p.patient_number, p.full_name as patient_name, ip.name as provider_name, i.invoice_number
       FROM claims c
       JOIN patients p ON p.id = c.patient_id
       JOIN insurance_providers ip ON ip.id = c.provider_id
       JOIN invoices i ON i.id = c.invoice_id
       ORDER BY c.created_at DESC LIMIT 100`
    )
    .all();

  const enquiries = db
    .prepare(`SELECT * FROM international_enquiries ORDER BY created_at DESC LIMIT 100`)
    .all();

  return NextResponse.json({
    providers,
    plans,
    policies,
    eligibilityChecks,
    authorisations,
    claims,
    enquiries,
  });
}

const InsuranceActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('upsert_provider'),
    id: z.number().int().positive().optional(),
    name: z.string().min(2).max(160),
    tpaAdministrator: z.string().max(160).optional(),
    contactPerson: z.string().max(120).optional(),
    phone: z.string().max(40).optional(),
    email: z.string().max(160).optional(),
    billingMode: z.enum(['direct_billing', 'reimbursement', 'both']).default('reimbursement'),
    approvalStatus: z.enum(['pending_approval', 'approved', 'suspended', 'expired']).default('pending_approval'),
    publiclyListed: z.boolean().default(false),
    contractReference: z.string().max(120).optional(),
    effectiveDate: z.string().optional(),
    expiryDate: z.string().optional(),
    requiredDocuments: z.string().max(600).optional(),
    submissionRules: z.string().max(600).optional(),
  }),
  z.object({
    action: z.literal('add_patient_policy'),
    patientId: z.number().int().positive(),
    providerId: z.number().int().positive(),
    planId: z.number().int().positive().optional(),
    policyNumber: z.string().min(2).max(120),
    cardNumber: z.string().max(120).optional(),
    policyholderName: z.string().min(2).max(140),
    dependantsNotes: z.string().max(300).optional(),
    coverageStart: z.string().optional(),
    coverageEnd: z.string().optional(),
    patientSharePct: z.number().int().min(0).max(100).default(0),
    deductiblePiastres: z.number().int().min(0).default(0),
    coverageLimitPiastres: z.number().int().min(0).optional(),
    currency: z.enum(['EGP', 'USD', 'EUR', 'GBP']).default('EGP'),
    exclusions: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('record_eligibility'),
    patientPolicyId: z.number().int().positive(),
    appointmentId: z.number().int().positive().optional(),
    verificationMethod: z.enum(['portal', 'phone', 'email', 'tpa_api', 'written_confirmation']),
    referenceNumber: z.string().min(2).max(120),
    isEligible: z.boolean(),
    approvedServices: z.string().max(500).optional(),
    coverageNotes: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('create_authorisation'),
    patientPolicyId: z.number().int().positive(),
    encounterId: z.number().int().positive().optional(),
    requestedServices: z.string().min(2).max(500),
    estimatedAmountPiastres: z.number().int().min(0),
    currency: z.enum(['EGP', 'USD', 'EUR', 'GBP']).default('EGP'),
    status: z.enum(['pending', 'approved', 'partially_approved', 'rejected', 'expired']).default('pending'),
    authReference: z.string().max(120).optional(),
    approvedLimitPiastres: z.number().int().min(0).optional(),
    validUntil: z.string().optional(),
    gopReference: z.string().max(120).optional(),
    gopAmountPiastres: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal('create_claim'),
    invoiceId: z.number().int().positive(),
    patientPolicyId: z.number().int().positive(),
    authorisationId: z.number().int().positive().optional(),
    gopId: z.number().int().positive().optional(),
  }),
  z.object({
    action: z.literal('update_claim_status'),
    claimId: z.number().int().positive(),
    status: z.enum([
      'draft',
      'awaiting_verification',
      'awaiting_authorisation',
      'ready_for_submission',
      'submitted',
      'pending',
      'partially_approved',
      'approved',
      'rejected',
      'paid',
      'closed',
    ]),
    approvedAmountPiastres: z.number().int().min(0).optional(),
    paidAmountPiastres: z.number().int().min(0).optional(),
    insurerResponseNotes: z.string().max(600).optional(),
    rejectionReason: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('update_enquiry'),
    enquiryId: z.number().int().positive(),
    status: z.enum(['new', 'contacted', 'collecting_docs', 'eligibility_pending', 'appointment_scheduled', 'closed']),
    coordinatorNotes: z.string().max(1000).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = InsuranceActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid insurance payload', issues: parsed.error.issues }, { status: 400 });
  }

  const p = parsed.data;

  if (p.action === 'update_enquiry') {
    if (!hasPermission(user, 'international:manage')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    db.prepare(
      `UPDATE international_enquiries
       SET status = ?, coordinator_notes = COALESCE(?, coordinator_notes), assigned_to = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(p.status, p.coordinatorNotes ?? null, user.id, p.enquiryId);
    recordAuditLog(db, {
      user,
      action: 'INTERNATIONAL_ENQUIRY_UPDATED',
      entityType: 'international_enquiry',
      entityId: p.enquiryId,
      summary: `International enquiry #${p.enquiryId} moved to ${p.status}`,
    });
    return NextResponse.json({ ok: true });
  }

  if (!hasPermission(user, 'insurance:write')) {
    return NextResponse.json({ error: 'Forbidden: insurance coordinator permission required' }, { status: 403 });
  }

  if (p.action === 'upsert_provider') {
    if (p.id) {
      db.prepare(
        `UPDATE insurance_providers
         SET name = ?, tpa_administrator = ?, contact_person = ?, phone = ?, email = ?, billing_mode = ?,
             approval_status = ?, publicly_listed = ?, contract_reference = ?, effective_date = ?, expiry_date = ?,
             required_documents = ?, submission_rules = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        p.name.trim(),
        p.tpaAdministrator ?? null,
        p.contactPerson ?? null,
        p.phone ?? null,
        p.email ?? null,
        p.billingMode,
        p.approvalStatus,
        p.publiclyListed ? 1 : 0,
        p.contractReference ?? null,
        p.effectiveDate ?? null,
        p.expiryDate ?? null,
        p.requiredDocuments ?? null,
        p.submissionRules ?? null,
        p.id
      );
      recordAuditLog(db, {
        user,
        action: 'INSURANCE_PROVIDER_UPDATED',
        entityType: 'insurance_provider',
        entityId: p.id,
        summary: `Updated insurer ${p.name} (approval=${p.approvalStatus}, public=${p.publiclyListed})`,
      });
      return NextResponse.json({ providerId: p.id });
    }

    const res = db
      .prepare(
        `INSERT INTO insurance_providers (name, tpa_administrator, contact_person, phone, email, billing_mode, approval_status, publicly_listed, contract_reference, effective_date, expiry_date, required_documents, submission_rules)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        p.name.trim(),
        p.tpaAdministrator ?? null,
        p.contactPerson ?? null,
        p.phone ?? null,
        p.email ?? null,
        p.billingMode,
        p.approvalStatus,
        p.publiclyListed ? 1 : 0,
        p.contractReference ?? null,
        p.effectiveDate ?? null,
        p.expiryDate ?? null,
        p.requiredDocuments ?? null,
        p.submissionRules ?? null
      );
    recordAuditLog(db, {
      user,
      action: 'INSURANCE_PROVIDER_CREATED',
      entityType: 'insurance_provider',
      entityId: Number(res.lastInsertRowid),
      summary: `Added insurer ${p.name} (${p.approvalStatus})`,
    });
    return NextResponse.json({ providerId: Number(res.lastInsertRowid) }, { status: 201 });
  }

  if (p.action === 'add_patient_policy') {
    const res = db
      .prepare(
        `INSERT INTO patient_policies (patient_id, provider_id, plan_id, policy_number, card_number, policyholder_name, dependants_notes, coverage_start, coverage_end, patient_share_pct, deductible_piastres, coverage_limit_piastres, currency, exclusions, coverage_verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
        p.patientId,
        p.providerId,
        p.planId ?? null,
        p.policyNumber.trim(),
        p.cardNumber ?? null,
        p.policyholderName.trim(),
        p.dependantsNotes ?? null,
        p.coverageStart ?? null,
        p.coverageEnd ?? null,
        p.patientSharePct,
        p.deductiblePiastres,
        p.coverageLimitPiastres ?? null,
        p.currency,
        p.exclusions ?? null
      );
    recordAuditLog(db, {
      user,
      action: 'PATIENT_POLICY_ADDED',
      entityType: 'patient_policy',
      entityId: Number(res.lastInsertRowid),
      summary: `Added unverified policy ${p.policyNumber} for patient #${p.patientId}`,
    });
    return NextResponse.json({ policyId: Number(res.lastInsertRowid) }, { status: 201 });
  }

  if (p.action === 'record_eligibility') {
    const id = withTransaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO eligibility_checks (patient_policy_id, appointment_id, verification_date, verification_method, verified_by, reference_number, is_eligible, approved_services, coverage_notes)
           VALUES (?, ?, datetime('now'), ?, ?, ?, ?, ?, ?)`
        )
        .run(
          p.patientPolicyId,
          p.appointmentId ?? null,
          p.verificationMethod,
          user.id,
          p.referenceNumber.trim(),
          p.isEligible ? 1 : 0,
          p.approvedServices ?? null,
          p.coverageNotes ?? null
        );
      db.prepare(`UPDATE patient_policies SET coverage_verified = ?, updated_at = datetime('now') WHERE id = ?`).run(
        p.isEligible ? 1 : 0,
        p.patientPolicyId
      );
      recordAuditLog(db, {
        user,
        action: 'ELIGIBILITY_VERIFIED',
        entityType: 'patient_policy',
        entityId: p.patientPolicyId,
        summary: `Eligibility check ref ${p.referenceNumber}: eligible=${p.isEligible}`,
      });
      return Number(res.lastInsertRowid);
    });
    return NextResponse.json({ eligibilityId: id }, { status: 201 });
  }

  if (p.action === 'create_authorisation') {
    const authId = withTransaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO authorisations (patient_policy_id, encounter_id, requested_services, estimated_amount_piastres, currency, status, auth_reference, approved_limit_piastres, valid_until, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          p.patientPolicyId,
          p.encounterId ?? null,
          p.requestedServices.trim(),
          p.estimatedAmountPiastres,
          p.currency,
          p.status,
          p.authReference ?? null,
          p.approvedLimitPiastres ?? null,
          p.validUntil ?? null,
          user.id
        );
      const id = Number(res.lastInsertRowid);
      if (p.gopReference && p.gopAmountPiastres !== undefined) {
        const policy = db
          .prepare(
            `SELECT ip.name FROM patient_policies pp JOIN insurance_providers ip ON ip.id = pp.provider_id WHERE pp.id = ?`
          )
          .get(p.patientPolicyId) as { name: string } | undefined;
        db.prepare(
          `INSERT INTO gop_records (authorisation_id, gop_reference, issued_by_insurer, guaranteed_amount_piastres, currency, issue_date, expiry_date)
           VALUES (?, ?, ?, ?, ?, date('now'), ?)`
        ).run(
          id,
          p.gopReference.trim(),
          policy?.name ?? 'Insurer',
          p.gopAmountPiastres,
          p.currency,
          p.validUntil ?? null
        );
      }
      recordAuditLog(db, {
        user,
        action: 'AUTHORISATION_CREATED',
        entityType: 'authorisation',
        entityId: id,
        summary: `Created pre-auth #${id} (${p.status})`,
      });
      return id;
    });
    return NextResponse.json({ authorisationId: authId }, { status: 201 });
  }

  if (p.action === 'create_claim') {
    const claim = withTransaction(db, () => {
      const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(p.invoiceId) as
        | { id: number; patient_id: number; total_piastres: number; currency: string }
        | undefined;
      const pol = db
        .prepare('SELECT id, provider_id, coverage_verified FROM patient_policies WHERE id = ?')
        .get(p.patientPolicyId) as
        | { id: number; provider_id: number; coverage_verified: number }
        | undefined;
      if (!inv || !pol) return { error: 'Invoice or patient policy not found' as const };

      const seq = (db.prepare('SELECT COUNT(*) as cnt FROM claims').get() as { cnt: number }).cnt + 1;
      const claimNumber = `CLM-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}-${crypto
        .randomBytes(1)
        .toString('hex')
        .toUpperCase()}`;

      const initialStatus: ClaimStatus = pol.coverage_verified ? 'ready_for_submission' : 'awaiting_verification';

      const res = db
        .prepare(
          `INSERT INTO claims (claim_number, invoice_id, patient_id, provider_id, patient_policy_id, authorisation_id, gop_id, status, claimed_amount_piastres, currency, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          claimNumber,
          inv.id,
          inv.patient_id,
          pol.provider_id,
          pol.id,
          p.authorisationId ?? null,
          p.gopId ?? null,
          initialStatus,
          inv.total_piastres,
          inv.currency,
          user.id
        );
      const claimId = Number(res.lastInsertRowid);
      const invItems = db.prepare('SELECT id, line_total_piastres FROM invoice_items WHERE invoice_id = ?').all(inv.id) as Array<{
        id: number;
        line_total_piastres: number;
      }>;
      for (const item of invItems) {
        db.prepare(
          `INSERT INTO claim_line_items (claim_id, invoice_item_id, claimed_piastres) VALUES (?, ?, ?)`
        ).run(claimId, item.id, item.line_total_piastres);
      }

      recordAuditLog(db, {
        user,
        action: 'CLAIM_CREATED',
        entityType: 'claim',
        entityId: claimId,
        summary: `Created claim ${claimNumber} (${initialStatus}) for invoice #${inv.id}`,
      });
      return { claimId, claimNumber, status: initialStatus };
    });

    if ('error' in claim) return NextResponse.json({ error: claim.error }, { status: 404 });
    return NextResponse.json(claim, { status: 201 });
  }

  // update_claim_status
  const existingClaim = db.prepare('SELECT * FROM claims WHERE id = ?').get(p.claimId) as
    | { id: number; claim_number: string; status: ClaimStatus; resubmission_count: number }
    | undefined;
  if (!existingClaim) return NextResponse.json({ error: 'Claim not found' }, { status: 404 });

  if (!canTransitionClaimStatus(existingClaim.status, p.status)) {
    return NextResponse.json(
      { error: `Invalid claim status transition from ${existingClaim.status} to ${p.status}` },
      { status: 400 }
    );
  }

  const isResubmit = existingClaim.status === 'rejected' && p.status === 'submitted';
  db.prepare(
    `UPDATE claims
     SET status = ?,
         approved_amount_piastres = COALESCE(?, approved_amount_piastres),
         paid_amount_piastres = COALESCE(?, paid_amount_piastres),
         insurer_response_notes = COALESCE(?, insurer_response_notes),
         rejection_reason = COALESCE(?, rejection_reason),
         submitted_at = CASE WHEN ? = 'submitted' AND submitted_at IS NULL THEN datetime('now') ELSE submitted_at END,
         resubmission_count = resubmission_count + ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    p.status,
    p.approvedAmountPiastres ?? null,
    p.paidAmountPiastres ?? null,
    p.insurerResponseNotes ?? null,
    p.rejectionReason ?? null,
    p.status,
    isResubmit ? 1 : 0,
    existingClaim.id
  );

  recordAuditLog(db, {
    user,
    action: 'CLAIM_STATUS_UPDATED',
    entityType: 'claim',
    entityId: existingClaim.id,
    summary: `Claim ${existingClaim.claim_number}: ${existingClaim.status} -> ${p.status}`,
  });

  return NextResponse.json({ ok: true });
}
