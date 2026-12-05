export const CLAIM_STATUSES = [
  'draft',
  'ready_for_submission',
  'submitted',
  'under_review',
  'partially_approved',
  'approved',
  'rejected',
  'paid',
] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const VALID_CLAIM_TRANSITIONS: Record<ClaimStatus, ClaimStatus[]> = {
  draft: ['ready_for_submission', 'rejected'],
  ready_for_submission: ['submitted', 'draft'],
  submitted: ['under_review', 'partially_approved', 'approved', 'rejected'],
  under_review: ['partially_approved', 'approved', 'rejected'],
  partially_approved: ['paid', 'submitted'],
  approved: ['paid'],
  rejected: ['draft', 'ready_for_submission', 'submitted'],
  paid: [],
};

export function canTransitionClaimStatus(from: ClaimStatus, to: ClaimStatus): boolean {
  if (from === to) return true;
  return VALID_CLAIM_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Policy & Coverage Guardrail:
 * An uploaded insurance card is NEVER proof of coverage.
 * Coverage requires BOTH:
 * 1. An approved insurer contract (for direct billing) OR verified eligibility record
 * 2. A positive eligibility check where is_eligible === true
 */
export function evaluateCoverageEligibility(input: {
  hasCardUpload: boolean;
  providerApprovalStatus: 'pending_approval' | 'approved' | 'suspended' | 'expired';
  billingMode: 'direct_billing' | 'reimbursement' | 'both';
  latestEligibilityIsEligible: boolean | null;
  requiresPreauth: boolean;
  authorisationStatus: 'pending' | 'approved' | 'partially_approved' | 'rejected' | 'expired' | null;
}): {
  coveredForDirectBilling: boolean;
  reimbursementEligibleOnly: boolean;
  reason: string;
} {
  if (input.latestEligibilityIsEligible !== true) {
    return {
      coveredForDirectBilling: false,
      reimbursementEligibleOnly: false,
      reason: input.hasCardUpload
        ? 'Card uploaded, but eligibility has not been verified with insurer.'
        : 'Eligibility verification required before confirming coverage.',
    };
  }

  if (input.providerApprovalStatus !== 'approved' || input.billingMode === 'reimbursement') {
    return {
      coveredForDirectBilling: false,
      reimbursementEligibleOnly: true,
      reason:
        'Provider is not active for direct billing; handle under patient-pay-and-reimbursement workflow.',
    };
  }

  if (
    input.requiresPreauth &&
    input.authorisationStatus !== 'approved' &&
    input.authorisationStatus !== 'partially_approved'
  ) {
    return {
      coveredForDirectBilling: false,
      reimbursementEligibleOnly: false,
      reason: 'Insurer pre-authorisation / GOP approval is required before direct billing.',
    };
  }

  return {
    coveredForDirectBilling: true,
    reimbursementEligibleOnly: false,
    reason: 'Verified eligibility and active direct-billing approval confirmed.',
  };
}

export function computeInsurerAndPatientShares(input: {
  totalPiastres: number;
  patientSharePct: number;
  deductiblePiastres: number;
  coverageLimitPiastres: number | null;
  isCoveredForDirectBilling: boolean;
}): {
  insurerPortionPiastres: number;
  patientPortionPiastres: number;
} {
  if (!input.isCoveredForDirectBilling) {
    return {
      insurerPortionPiastres: 0,
      patientPortionPiastres: input.totalPiastres,
    };
  }

  const deductibleApplied = Math.min(input.totalPiastres, Math.max(0, input.deductiblePiastres));
  const afterDeductible = input.totalPiastres - deductibleApplied;
  const coPayPct = Math.min(100, Math.max(0, input.patientSharePct));
  const coPayPiastres = Math.round((afterDeductible * coPayPct) / 100);
  let insurerPortionPiastres = afterDeductible - coPayPiastres;

  if (input.coverageLimitPiastres !== null && input.coverageLimitPiastres >= 0) {
    insurerPortionPiastres = Math.min(insurerPortionPiastres, input.coverageLimitPiastres);
  }

  const patientPortionPiastres = input.totalPiastres - insurerPortionPiastres;
  return {
    insurerPortionPiastres,
    patientPortionPiastres,
  };
}
