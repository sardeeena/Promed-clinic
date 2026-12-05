-- Migration 0004: Insurance Contracts, Policies, Eligibility, Authorisations, GOP, Billing, Payments, Refunds, Expenses & Reconciliations
-- Monetary Representation Standard:
-- - All monetary amounts are stored as exact BIGINT minor units (piastres / cents, where 100 minor units = 1 major currency unit).
-- - Exchange rates use NUMERIC(14, 6), NEVER REAL/DOUBLE PRECISION floating point.

-- 1. Insurance Partners, Plans & Patient Policies
CREATE TABLE public.insurance_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  tpa_administrator TEXT,
  billing_mode TEXT NOT NULL DEFAULT 'direct_billing' CHECK (billing_mode IN ('direct_billing', 'reimbursement', 'both')),
  approval_status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (
    approval_status IN ('pending_approval', 'approved', 'suspended', 'expired')
  ),
  publicly_listed BOOLEAN NOT NULL DEFAULT FALSE,
  contract_reference TEXT,
  contract_valid_until DATE,
  contact_email TEXT,
  contact_phone TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_insurance_providers_updated_at
  BEFORE UPDATE ON public.insurance_providers
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE TABLE public.insurance_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES public.insurance_providers(id) ON DELETE RESTRICT,
  plan_code TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  default_patient_share_pct INTEGER NOT NULL DEFAULT 20 CHECK (default_patient_share_pct BETWEEN 0 AND 100),
  default_deductible_piastres BIGINT NOT NULL DEFAULT 0 CHECK (default_deductible_piastres >= 0),
  annual_limit_piastres BIGINT CHECK (annual_limit_piastres >= 0),
  requires_preauth BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider_id, plan_code)
);

CREATE TABLE public.patient_insurance_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  provider_id UUID NOT NULL REFERENCES public.insurance_providers(id) ON DELETE RESTRICT,
  plan_id UUID REFERENCES public.insurance_plans(id) ON DELETE SET NULL,
  policy_number TEXT NOT NULL,
  policyholder_name TEXT NOT NULL,
  member_id TEXT,
  coverage_start DATE,
  coverage_end DATE,
  patient_share_pct INTEGER NOT NULL DEFAULT 20 CHECK (patient_share_pct BETWEEN 0 AND 100),
  deductible_piastres BIGINT NOT NULL DEFAULT 0 CHECK (deductible_piastres >= 0),
  coverage_limit_piastres BIGINT CHECK (coverage_limit_piastres >= 0),
  coverage_verified BOOLEAN NOT NULL DEFAULT FALSE,
  card_attachment_id UUID REFERENCES public.medical_attachments(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_patient_policies_updated_at
  BEFORE UPDATE ON public.patient_insurance_policies
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE INDEX idx_patient_policies_patient ON public.patient_insurance_policies(patient_id);

CREATE TABLE public.eligibility_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_policy_id UUID NOT NULL REFERENCES public.patient_insurance_policies(id) ON DELETE RESTRICT,
  verification_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verification_method TEXT NOT NULL CHECK (
    verification_method IN ('portal', 'phone', 'email', 'tpa_api', 'written_confirmation')
  ),
  verified_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reference_number TEXT NOT NULL,
  is_eligible BOOLEAN NOT NULL,
  coverage_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.authorizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_policy_id UUID NOT NULL REFERENCES public.patient_insurance_policies(id) ON DELETE RESTRICT,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  requested_services TEXT NOT NULL,
  estimated_amount_piastres BIGINT NOT NULL CHECK (estimated_amount_piastres >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'partially_approved', 'rejected', 'expired')
  ),
  auth_reference TEXT,
  valid_until DATE,
  requested_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_authorizations_updated_at
  BEFORE UPDATE ON public.authorizations
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE TABLE public.guarantees_of_payment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  authorization_id UUID REFERENCES public.authorizations(id) ON DELETE SET NULL,
  patient_policy_id UUID NOT NULL REFERENCES public.patient_insurance_policies(id) ON DELETE RESTRICT,
  gop_reference TEXT NOT NULL UNIQUE,
  approved_amount_piastres BIGINT NOT NULL CHECK (approved_amount_piastres >= 0),
  currency TEXT NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD', 'EUR', 'GBP')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_until DATE,
  attachment_id UUID REFERENCES public.medical_attachments(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'utilized', 'expired', 'revoked')),
  recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Financial Categories, Invoices, Payments, Allocations, Refunds, Expenses, Ledger & Closings
CREATE TABLE public.financial_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('revenue', 'expense')),
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  encounter_id UUID REFERENCES public.clinical_encounters(id) ON DELETE SET NULL,
  patient_policy_id UUID REFERENCES public.patient_insurance_policies(id) ON DELETE SET NULL,
  currency TEXT NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD', 'EUR', 'GBP')),
  exchange_rate_to_egp NUMERIC(14, 6) NOT NULL DEFAULT 1.000000 CHECK (exchange_rate_to_egp > 0),
  subtotal_piastres BIGINT NOT NULL CHECK (subtotal_piastres >= 0),
  discount_piastres BIGINT NOT NULL DEFAULT 0 CHECK (discount_piastres >= 0),
  discount_reason TEXT,
  tax_piastres BIGINT NOT NULL DEFAULT 0 CHECK (tax_piastres >= 0),
  total_piastres BIGINT NOT NULL CHECK (total_piastres >= 0),
  insurer_portion_piastres BIGINT NOT NULL DEFAULT 0 CHECK (insurer_portion_piastres >= 0),
  patient_portion_piastres BIGINT NOT NULL CHECK (patient_portion_piastres >= 0),
  paid_piastres BIGINT NOT NULL DEFAULT 0 CHECK (paid_piastres >= 0),
  refunded_piastres BIGINT NOT NULL DEFAULT 0 CHECK (refunded_piastres >= 0),
  status TEXT NOT NULL DEFAULT 'issued' CHECK (
    status IN ('draft', 'issued', 'partially_paid', 'paid', 'refunded', 'void')
  ),
  issued_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_invoice_portion_sum CHECK (insurer_portion_piastres + patient_portion_piastres = total_piastres)
);

CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE INDEX idx_invoices_patient ON public.invoices(patient_id, issued_at DESC);
CREATE INDEX idx_invoices_status ON public.invoices(status);

CREATE TABLE public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  item_type TEXT NOT NULL DEFAULT 'service' CHECK (
    item_type IN ('consultation', 'service', 'laboratory', 'medication', 'other')
  ),
  description TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_piastres BIGINT NOT NULL CHECK (unit_price_piastres >= 0),
  line_total_piastres BIGINT NOT NULL CHECK (line_total_piastres >= 0)
);

CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE,
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  payer_type TEXT NOT NULL DEFAULT 'patient' CHECK (payer_type IN ('patient', 'insurer', 'tpa')),
  payment_method TEXT NOT NULL CHECK (
    payment_method IN ('cash', 'card', 'bank_transfer', 'insurer_settlement')
  ),
  amount_piastres BIGINT NOT NULL CHECK (amount_piastres > 0),
  currency TEXT NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD', 'EUR', 'GBP')),
  reference_note TEXT,
  received_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payments_invoice ON public.payments(invoice_id);
CREATE INDEX idx_payments_paid_at ON public.payments(paid_at);

CREATE TABLE public.payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  invoice_item_id UUID NOT NULL REFERENCES public.invoice_items(id) ON DELETE RESTRICT,
  allocated_piastres BIGINT NOT NULL CHECK (allocated_piastres > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_number TEXT NOT NULL UNIQUE,
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  payment_id UUID REFERENCES public.payments(id) ON DELETE RESTRICT,
  amount_piastres BIGINT NOT NULL CHECK (amount_piastres > 0),
  refund_method TEXT NOT NULL CHECK (refund_method IN ('cash', 'card_reversal', 'bank_transfer')),
  reason TEXT NOT NULL,
  approved_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  processed_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  refunded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  category_id UUID NOT NULL REFERENCES public.financial_categories(id) ON DELETE RESTRICT,
  vendor_name TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_piastres BIGINT NOT NULL CHECK (amount_piastres > 0),
  currency TEXT NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD', 'EUR', 'GBP')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'bank_transfer', 'card')),
  expense_date DATE NOT NULL,
  recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_expenses_date ON public.expenses(expense_date DESC);

CREATE TABLE public.financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('payment', 'refund', 'expense', 'claim_settlement')),
  direction TEXT NOT NULL CHECK (direction IN ('inflow', 'outflow')),
  payment_method TEXT NOT NULL,
  amount_piastres BIGINT NOT NULL CHECK (amount_piastres > 0),
  currency TEXT NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD', 'EUR', 'GBP')),
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE RESTRICT,
  payment_id UUID REFERENCES public.payments(id) ON DELETE RESTRICT,
  refund_id UUID REFERENCES public.refunds(id) ON DELETE RESTRICT,
  expense_id UUID REFERENCES public.expenses(id) ON DELETE RESTRICT,
  recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_financial_tx_occurred ON public.financial_transactions(occurred_at DESC);

CREATE TABLE public.daily_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  closing_date DATE NOT NULL,
  cash_collected_piastres BIGINT NOT NULL DEFAULT 0,
  card_collected_piastres BIGINT NOT NULL DEFAULT 0,
  bank_transfer_collected_piastres BIGINT NOT NULL DEFAULT 0,
  cash_refunded_piastres BIGINT NOT NULL DEFAULT 0,
  cash_expenses_piastres BIGINT NOT NULL DEFAULT 0,
  expected_cash_drawer_piastres BIGINT NOT NULL DEFAULT 0,
  actual_counted_cash_piastres BIGINT NOT NULL DEFAULT 0,
  variance_piastres BIGINT NOT NULL DEFAULT 0,
  notes TEXT,
  closed_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (branch_id, closing_date)
);

-- 3. Insurance Claims, Items, Documents, Payments & Reconciliations
CREATE TABLE public.insurance_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_number TEXT NOT NULL UNIQUE,
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  provider_id UUID NOT NULL REFERENCES public.insurance_providers(id) ON DELETE RESTRICT,
  patient_policy_id UUID NOT NULL REFERENCES public.patient_insurance_policies(id) ON DELETE RESTRICT,
  gop_id UUID REFERENCES public.guarantees_of_payment(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'ready_for_submission' CHECK (
    status IN (
      'draft',
      'ready_for_submission',
      'submitted',
      'under_review',
      'partially_approved',
      'approved',
      'rejected',
      'paid'
    )
  ),
  claimed_amount_piastres BIGINT NOT NULL CHECK (claimed_amount_piastres >= 0),
  approved_amount_piastres BIGINT NOT NULL DEFAULT 0 CHECK (approved_amount_piastres >= 0),
  paid_amount_piastres BIGINT NOT NULL DEFAULT 0 CHECK (paid_amount_piastres >= 0),
  currency TEXT NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD', 'EUR', 'GBP')),
  submitted_at TIMESTAMPTZ,
  rejection_reason TEXT,
  resubmission_count INTEGER NOT NULL DEFAULT 0 CHECK (resubmission_count >= 0),
  notes TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_insurance_claims_updated_at
  BEFORE UPDATE ON public.insurance_claims
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE TABLE public.insurance_claim_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES public.insurance_claims(id) ON DELETE CASCADE,
  invoice_item_id UUID REFERENCES public.invoice_items(id) ON DELETE SET NULL,
  service_description TEXT NOT NULL,
  claimed_amount_piastres BIGINT NOT NULL CHECK (claimed_amount_piastres >= 0),
  approved_amount_piastres BIGINT NOT NULL DEFAULT 0 CHECK (approved_amount_piastres >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'partially_approved', 'rejected'))
);

CREATE TABLE public.claim_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES public.insurance_claims(id) ON DELETE CASCADE,
  attachment_id UUID NOT NULL REFERENCES public.medical_attachments(id) ON DELETE RESTRICT,
  document_role TEXT NOT NULL CHECK (document_role IN ('invoice', 'gop', 'medical_report', 'lab_result', 'id_card', 'other')),
  attached_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  attached_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (claim_id, attachment_id)
);

CREATE TABLE public.claim_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES public.insurance_claims(id) ON DELETE RESTRICT,
  payment_id UUID REFERENCES public.payments(id) ON DELETE RESTRICT,
  amount_piastres BIGINT NOT NULL CHECK (amount_piastres > 0),
  remittance_reference TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT
);

CREATE TABLE public.claim_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL UNIQUE REFERENCES public.insurance_claims(id) ON DELETE RESTRICT,
  expected_amount_piastres BIGINT NOT NULL CHECK (expected_amount_piastres >= 0),
  settled_amount_piastres BIGINT NOT NULL CHECK (settled_amount_piastres >= 0),
  writeoff_amount_piastres BIGINT NOT NULL DEFAULT 0 CHECK (writeoff_amount_piastres >= 0),
  status TEXT NOT NULL DEFAULT 'reconciled' CHECK (status IN ('reconciled', 'discrepancy_flagged', 'written_off')),
  reconciled_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reconciled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT
);

-- Financial immutability triggers: prevent silent deletion/mutation of completed financial ledger entries
CREATE TRIGGER trg_payments_immutable
  BEFORE UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION internal.block_immutable_write();

CREATE TRIGGER trg_refunds_immutable
  BEFORE UPDATE OR DELETE ON public.refunds
  FOR EACH ROW EXECUTE FUNCTION internal.block_immutable_write();

CREATE TRIGGER trg_financial_tx_immutable
  BEFORE UPDATE OR DELETE ON public.financial_transactions
  FOR EACH ROW EXECUTE FUNCTION internal.block_immutable_write();

CREATE TRIGGER trg_claim_payments_immutable
  BEFORE UPDATE OR DELETE ON public.claim_payments
  FOR EACH ROW EXECUTE FUNCTION internal.block_immutable_write();
