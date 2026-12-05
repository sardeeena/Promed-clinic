import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest, hasAnyPermission, hasPermission } from '@/lib/auth/rbac';
import { canTransitionClaimStatus, CLAIM_STATUSES, type ClaimStatus } from '@/lib/domain/insurance';
import { recordAuditLog } from '@/lib/audit';
import { handleApiError, jsonNoStore } from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasAnyPermission(auth.user, ['insurance:read', 'international:manage'])) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const admin = getSupabaseAdminClient();
    const [
      { data: providers },
      { data: plans },
      { data: policyRows },
      { data: eligRows },
      { data: authRows },
      { data: claimRows },
      { data: enquiryRows },
    ] = await Promise.all([
      admin.from('insurance_providers').select('*').order('name', { ascending: true }),
      admin.from('insurance_plans').select('*').order('provider_id').order('plan_name'),
      admin
        .from('patient_insurance_policies')
        .select('*, patients!inner(patient_number, full_name), insurance_providers!inner(name, approval_status)')
        .order('created_at', { ascending: false }),
      admin
        .from('eligibility_checks')
        .select('*, profiles:verified_by(full_name_en)')
        .order('verification_date', { ascending: false })
        .limit(100),
      admin
        .from('authorizations')
        .select('*, guarantees_of_payment(gop_reference, approved_amount_piastres, issued_at, valid_until)')
        .order('created_at', { ascending: false })
        .limit(100),
      admin
        .from('insurance_claims')
        .select(
          `*,
           patients!inner(patient_number, full_name),
           insurance_providers!inner(name),
           invoices!inner(invoice_number)`
        )
        .order('created_at', { ascending: false })
        .limit(100),
      admin.from('international_enquiries').select('*').order('created_at', { ascending: false }).limit(100),
    ]);

    const latestEligByPolicy = new Map<string, { is_eligible: boolean; verification_date: string }>();
    for (const ec of eligRows ?? []) {
      if (!latestEligByPolicy.has(ec.patient_policy_id)) {
        latestEligByPolicy.set(ec.patient_policy_id, {
          is_eligible: Boolean(ec.is_eligible),
          verification_date: ec.verification_date,
        });
      }
    }

    const policies = (policyRows ?? []).map((pp) => {
      const pat = pp.patients as unknown as { patient_number: string; full_name: string };
      const prov = pp.insurance_providers as unknown as { name: string; approval_status: string };
      const elig = latestEligByPolicy.get(pp.id);
      return {
        ...pp,
        patient_number: pat.patient_number,
        patient_name: pat.full_name,
        provider_name: prov.name,
        provider_approval_status: prov.approval_status,
        latest_eligible: elig ? (elig.is_eligible ? 1 : 0) : null,
        latest_verification_date: elig?.verification_date ?? null,
      };
    });

    const eligibilityChecks = (eligRows ?? []).map((ec) => ({
      ...ec,
      verified_by_name: ((ec.profiles as unknown as { full_name_en?: string } | null)?.full_name_en) ?? 'Coordinator',
    }));

    const authorisations = (authRows ?? []).map((a) => {
      const gops = Array.isArray(a.guarantees_of_payment)
        ? a.guarantees_of_payment
        : a.guarantees_of_payment
        ? [a.guarantees_of_payment]
        : [];
      const gop = gops[0] as
        | { gop_reference?: string; approved_amount_piastres?: number; issued_at?: string; valid_until?: string | null }
        | undefined;
      return {
        ...a,
        gop_reference: gop?.gop_reference ?? null,
        guaranteed_amount_piastres: gop?.approved_amount_piastres ?? null,
        gop_issue_date: gop?.issued_at ?? null,
        gop_expiry_date: gop?.valid_until ?? null,
      };
    });

    const claims = (claimRows ?? []).map((c) => {
      const pat = c.patients as unknown as { patient_number: string; full_name: string };
      const prov = c.insurance_providers as unknown as { name: string };
      const inv = c.invoices as unknown as { invoice_number: string };
      return {
        ...c,
        patient_number: pat.patient_number,
        patient_name: pat.full_name,
        provider_name: prov.name,
        invoice_number: inv.invoice_number,
      };
    });

    const enquiries = (enquiryRows ?? []).map((e) => ({
      ...e,
      full_name: e.patient_name,
      phone: e.phone_whatsapp,
    }));

    return jsonNoStore({
      providers: providers ?? [],
      plans: plans ?? [],
      policies,
      eligibilityChecks,
      authorisations,
      claims,
      enquiries,
    });
  } catch (err) {
    return handleApiError(err, 'Unable to load insurance records');
  }
}

const InsuranceActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('upsert_provider'),
    id: z.string().uuid().optional(),
    name: z.string().min(2).max(160),
    tpaAdministrator: z.string().max(160).optional(),
    phone: z.string().max(40).optional(),
    email: z.string().max(160).optional(),
    billingMode: z.enum(['direct_billing', 'reimbursement', 'both']).default('reimbursement'),
    approvalStatus: z.enum(['pending_approval', 'approved', 'suspended', 'expired']).default('pending_approval'),
    publiclyListed: z.boolean().default(false),
    contractReference: z.string().max(120).optional(),
    expiryDate: z.string().optional(),
    notes: z.string().max(600).optional(),
  }),
  z.object({
    action: z.literal('add_patient_policy'),
    patientId: z.string().uuid(),
    providerId: z.string().uuid(),
    planId: z.string().uuid().optional(),
    policyNumber: z.string().min(2).max(120),
    memberId: z.string().max(120).optional(),
    policyholderName: z.string().min(2).max(140),
    coverageStart: z.string().optional(),
    coverageEnd: z.string().optional(),
    patientSharePct: z.number().int().min(0).max(100).default(0),
    deductiblePiastres: z.number().int().min(0).default(0),
    coverageLimitPiastres: z.number().int().min(0).optional(),
    notes: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('record_eligibility'),
    patientPolicyId: z.string().uuid(),
    verificationMethod: z.enum(['portal', 'phone', 'email', 'tpa_api', 'written_confirmation']),
    referenceNumber: z.string().min(2).max(120),
    isEligible: z.boolean(),
    coverageNotes: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('create_authorisation'),
    patientPolicyId: z.string().uuid(),
    appointmentId: z.string().uuid().optional(),
    requestedServices: z.string().min(2).max(500),
    estimatedAmountPiastres: z.number().int().min(0),
    currency: z.enum(['EGP', 'USD', 'EUR', 'GBP']).default('EGP'),
    status: z.enum(['pending', 'approved', 'partially_approved', 'rejected', 'expired']).default('pending'),
    authReference: z.string().max(120).optional(),
    validUntil: z.string().optional(),
    gopReference: z.string().max(120).optional(),
    gopAmountPiastres: z.number().int().min(0).optional(),
    notes: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('create_claim'),
    invoiceId: z.string().uuid(),
    patientPolicyId: z.string().uuid(),
    gopId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal('update_claim_status'),
    claimId: z.string().uuid(),
    status: z.enum(CLAIM_STATUSES),
    approvedAmountPiastres: z.number().int().min(0).optional(),
    paidAmountPiastres: z.number().int().min(0).optional(),
    notes: z.string().max(600).optional(),
    rejectionReason: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('update_enquiry'),
    enquiryId: z.string().uuid(),
    status: z.enum(['new', 'contacted', 'collecting_docs', 'eligibility_pending', 'appointment_scheduled', 'closed']),
    coordinatorNotes: z.string().max(1000).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });

    const parsed = InsuranceActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid insurance payload', issues: parsed.error.issues }, { status: 400 });
    }

    const p = parsed.data;
    const admin = getSupabaseAdminClient();

    if (p.action === 'update_enquiry') {
      if (!hasPermission(auth.user, 'international:manage')) {
        return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      }
      const { error: enqErr } = await admin
        .from('international_enquiries')
        .update({
          status: p.status,
          coordinator_notes: p.coordinatorNotes ?? undefined,
          assigned_to: auth.user.id,
        })
        .eq('id', p.enquiryId);
      if (enqErr) return jsonNoStore({ error: enqErr.message }, { status: 400 });

      await recordAuditLog({
        user: auth.user,
        action: 'INTERNATIONAL_ENQUIRY_UPDATED',
        entityType: 'international_enquiry',
        entityId: p.enquiryId,
        summary: `International enquiry ${p.enquiryId} moved to ${p.status}`,
      });
      return jsonNoStore({ ok: true });
    }

    if (!hasPermission(auth.user, 'insurance:write')) {
      return jsonNoStore({ error: 'Forbidden: insurance coordinator permission required' }, { status: 403 });
    }

    if (p.action === 'upsert_provider') {
      const row = {
        name: p.name.trim(),
        tpa_administrator: p.tpaAdministrator ?? null,
        contact_phone: p.phone ?? null,
        contact_email: p.email ?? null,
        billing_mode: p.billingMode,
        approval_status: p.approvalStatus,
        publicly_listed: p.publiclyListed,
        contract_reference: p.contractReference ?? null,
        contract_valid_until: p.expiryDate || null,
        notes: p.notes ?? null,
      };

      if (p.id) {
        const { error: updErr } = await admin.from('insurance_providers').update(row).eq('id', p.id);
        if (updErr) return jsonNoStore({ error: updErr.message }, { status: 400 });
        await recordAuditLog({
          user: auth.user,
          action: 'INSURANCE_PROVIDER_UPDATED',
          entityType: 'insurance_provider',
          entityId: p.id,
          summary: `Updated insurer ${p.name} (approval=${p.approvalStatus}, public=${p.publiclyListed})`,
        });
        return jsonNoStore({ providerId: p.id });
      }

      const { data: created, error: insErr } = await admin
        .from('insurance_providers')
        .insert(row)
        .select('id')
        .single();
      if (insErr || !created) return jsonNoStore({ error: insErr?.message || 'Unable to save provider' }, { status: 400 });

      await recordAuditLog({
        user: auth.user,
        action: 'INSURANCE_PROVIDER_CREATED',
        entityType: 'insurance_provider',
        entityId: created.id,
        summary: `Added insurer ${p.name} (${p.approvalStatus})`,
      });
      return jsonNoStore({ providerId: created.id }, { status: 201 });
    }

    if (p.action === 'add_patient_policy') {
      const { data: created, error: polErr } = await admin
        .from('patient_insurance_policies')
        .insert({
          patient_id: p.patientId,
          provider_id: p.providerId,
          plan_id: p.planId ?? null,
          policy_number: p.policyNumber.trim(),
          member_id: p.memberId ?? null,
          policyholder_name: p.policyholderName.trim(),
          coverage_start: p.coverageStart || null,
          coverage_end: p.coverageEnd || null,
          patient_share_pct: p.patientSharePct,
          deductible_piastres: p.deductiblePiastres,
          coverage_limit_piastres: p.coverageLimitPiastres ?? null,
          coverage_verified: false,
          notes: p.notes ?? null,
        })
        .select('id')
        .single();

      if (polErr || !created) return jsonNoStore({ error: polErr?.message || 'Unable to save policy' }, { status: 400 });

      await recordAuditLog({
        user: auth.user,
        action: 'PATIENT_POLICY_ADDED',
        entityType: 'patient_policy',
        entityId: created.id,
        summary: `Added unverified policy ${p.policyNumber} for patient ${p.patientId}`,
      });
      return jsonNoStore({ policyId: created.id }, { status: 201 });
    }

    if (p.action === 'record_eligibility') {
      const { data: elig, error: elErr } = await admin
        .from('eligibility_checks')
        .insert({
          patient_policy_id: p.patientPolicyId,
          verification_method: p.verificationMethod,
          verified_by: auth.user.id,
          reference_number: p.referenceNumber.trim(),
          is_eligible: p.isEligible,
          coverage_notes: p.coverageNotes ?? null,
        })
        .select('id')
        .single();

      if (elErr || !elig) return jsonNoStore({ error: elErr?.message || 'Unable to log eligibility check' }, { status: 400 });

      await admin
        .from('patient_insurance_policies')
        .update({ coverage_verified: p.isEligible })
        .eq('id', p.patientPolicyId);

      await recordAuditLog({
        user: auth.user,
        action: 'ELIGIBILITY_VERIFIED',
        entityType: 'patient_policy',
        entityId: p.patientPolicyId,
        summary: `Eligibility check ref ${p.referenceNumber}: eligible=${p.isEligible}`,
      });
      return jsonNoStore({ eligibilityId: elig.id }, { status: 201 });
    }

    if (p.action === 'create_authorisation') {
      const { data: authRow, error: aErr } = await admin
        .from('authorizations')
        .insert({
          patient_policy_id: p.patientPolicyId,
          appointment_id: p.appointmentId ?? null,
          requested_services: p.requestedServices.trim(),
          estimated_amount_piastres: p.estimatedAmountPiastres,
          status: p.status,
          auth_reference: p.authReference ?? null,
          valid_until: p.validUntil || null,
          requested_by: auth.user.id,
          notes: p.notes ?? null,
        })
        .select('id')
        .single();

      if (aErr || !authRow) return jsonNoStore({ error: aErr?.message || 'Unable to create authorization' }, { status: 400 });

      if (p.gopReference && p.gopAmountPiastres !== undefined) {
        await admin.from('guarantees_of_payment').insert({
          authorization_id: authRow.id,
          patient_policy_id: p.patientPolicyId,
          gop_reference: p.gopReference.trim(),
          approved_amount_piastres: p.gopAmountPiastres,
          currency: p.currency,
          valid_until: p.validUntil || null,
          status: 'active',
          recorded_by: auth.user.id,
        });
      }

      await recordAuditLog({
        user: auth.user,
        action: 'AUTHORISATION_CREATED',
        entityType: 'authorisation',
        entityId: authRow.id,
        summary: `Created pre-auth ${authRow.id} (${p.status})`,
      });
      return jsonNoStore({ authorisationId: authRow.id }, { status: 201 });
    }

    if (p.action === 'create_claim') {
      const [{ data: inv }, { data: pol }, { data: invItems }] = await Promise.all([
        admin.from('invoices').select('id, patient_id, total_piastres, currency').eq('id', p.invoiceId).maybeSingle(),
        admin
          .from('patient_insurance_policies')
          .select('id, provider_id, coverage_verified')
          .eq('id', p.patientPolicyId)
          .maybeSingle(),
        admin.from('invoice_items').select('id, description, line_total_piastres').eq('invoice_id', p.invoiceId),
      ]);

      if (!inv || !pol) {
        return jsonNoStore({ error: 'Invoice or patient policy not found' }, { status: 404 });
      }

      const { count } = await admin.from('insurance_claims').select('id', { count: 'exact', head: true });
      const claimNumber = `CLM-${new Date().getFullYear()}-${String((count ?? 0) + 10001).padStart(5, '0')}-${crypto
        .randomBytes(1)
        .toString('hex')
        .toUpperCase()}`;

      const initialStatus: ClaimStatus = pol.coverage_verified ? 'ready_for_submission' : 'draft';
      const { data: claim, error: clmErr } = await admin
        .from('insurance_claims')
        .insert({
          claim_number: claimNumber,
          invoice_id: inv.id,
          patient_id: inv.patient_id,
          provider_id: pol.provider_id,
          patient_policy_id: pol.id,
          gop_id: p.gopId ?? null,
          status: initialStatus,
          claimed_amount_piastres: inv.total_piastres,
          currency: inv.currency,
          created_by: auth.user.id,
        })
        .select('id')
        .single();

      if (clmErr || !claim) return jsonNoStore({ error: clmErr?.message || 'Unable to create claim' }, { status: 400 });

      if (invItems && invItems.length > 0) {
        await admin.from('insurance_claim_items').insert(
          invItems.map((it) => ({
            claim_id: claim.id,
            invoice_item_id: it.id,
            service_description: it.description,
            claimed_amount_piastres: it.line_total_piastres,
          }))
        );
      }

      await recordAuditLog({
        user: auth.user,
        action: 'CLAIM_CREATED',
        entityType: 'claim',
        entityId: claim.id,
        summary: `Created claim ${claimNumber} (${initialStatus}) for invoice ${inv.id}`,
      });
      return jsonNoStore({ claimId: claim.id, claimNumber, status: initialStatus }, { status: 201 });
    }

    const { data: existingClaim } = await admin
      .from('insurance_claims')
      .select('id, claim_number, status, resubmission_count, submitted_at')
      .eq('id', p.claimId)
      .maybeSingle();

    if (!existingClaim) return jsonNoStore({ error: 'Claim not found' }, { status: 404 });

    const currentStatus = existingClaim.status as ClaimStatus;
    if (!canTransitionClaimStatus(currentStatus, p.status)) {
      return jsonNoStore(
        { error: `Invalid claim status transition from ${currentStatus} to ${p.status}` },
        { status: 400 }
      );
    }

    const isResubmit = currentStatus === 'rejected' && p.status === 'submitted';
    const updates: Record<string, unknown> = {
      status: p.status,
      resubmission_count: existingClaim.resubmission_count + (isResubmit ? 1 : 0),
    };
    if (p.approvedAmountPiastres !== undefined) updates.approved_amount_piastres = p.approvedAmountPiastres;
    if (p.paidAmountPiastres !== undefined) updates.paid_amount_piastres = p.paidAmountPiastres;
    if (p.notes !== undefined) updates.notes = p.notes;
    if (p.rejectionReason !== undefined) updates.rejection_reason = p.rejectionReason;
    if (p.status === 'submitted' && !existingClaim.submitted_at) {
      updates.submitted_at = new Date().toISOString();
    }

    const { error: updErr } = await admin.from('insurance_claims').update(updates).eq('id', existingClaim.id);
    if (updErr) return jsonNoStore({ error: updErr.message }, { status: 400 });

    await recordAuditLog({
      user: auth.user,
      action: 'CLAIM_STATUS_UPDATED',
      entityType: 'claim',
      entityId: existingClaim.id,
      summary: `Claim ${existingClaim.claim_number}: ${currentStatus} -> ${p.status}`,
    });

    return jsonNoStore({ ok: true });
  } catch (err) {
    return handleApiError(err, 'Unable to process insurance request');
  }
}
