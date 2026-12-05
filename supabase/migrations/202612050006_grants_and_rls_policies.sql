-- Migration 0006: Explicit PostgreSQL Grants, Internal RLS Authorization Predicates, and Granular Row Level Security
-- Conforms to 2026 Supabase Data API rules:
--   1. New public tables have zero Data API access until explicit GRANT + ENABLE ROW LEVEL SECURITY + RLS policies.
--   2. Never uses auth.role(); always specifies explicit `TO anon` / `TO authenticated` clauses + ownership/permission predicates.
--   3. Narrow SECURITY DEFINER predicates reside in unexposed `internal` schema to prevent RLS self-reference recursion.

-- ============================================================================
-- SECTION 1: Baseline REVOKE & Explicit Per-Table PostgreSQL GRANTS
-- ============================================================================

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

GRANT EXECUTE ON FUNCTION
  public.consume_rate_limit(TEXT, INTEGER, INTEGER),
  public.claim_first_super_admin(UUID, UUID, TEXT, TEXT, TEXT),
  public.book_appointment_atomic(UUID, UUID, UUID, DATE, TIME, TIME, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, BOOLEAN),
  public.reschedule_appointment_atomic(UUID, DATE, TIME, TIME, UUID, TEXT),
  public.cancel_appointment_atomic(UUID, UUID, TEXT, TEXT),
  public.create_invoice_atomic(UUID, UUID, UUID, TEXT, BIGINT, BIGINT, BIGINT, JSONB, UUID),
  public.record_payment_atomic(UUID, TEXT, TEXT, BIGINT, TEXT, UUID),
  public.record_refund_atomic(UUID, BIGINT, TEXT, TEXT, UUID, UUID),
  public.close_daily_cash_atomic(UUID, DATE, BIGINT, TEXT, UUID)
TO service_role;

-- Public non-PHI catalog & CMS tables readable by `anon` and `authenticated`
GRANT SELECT ON
  public.organizations,
  public.branches,
  public.specialties,
  public.services,
  public.doctors,
  public.doctor_specialties,
  public.doctor_services,
  public.clinic_schedules,
  public.doctor_schedules,
  public.doctor_leaves,
  public.holidays,
  public.appointment_types,
  public.booking_sources,
  public.insurance_providers,
  public.insurance_plans,
  public.articles,
  public.faqs,
  public.system_settings
TO anon, authenticated;

-- Authenticated operational tables (explicit least-privilege operations only; RLS filters rows strictly by role/ownership)
GRANT SELECT ON
  public.roles,
  public.permissions,
  public.role_permissions,
  public.financial_categories,
  public.notification_templates,
  public.user_roles,
  public.patient_profiles,
  public.appointment_status_history,
  public.appointment_cancellations,
  public.appointment_reschedules,
  public.audit_logs
TO authenticated;

GRANT SELECT, UPDATE ON public.profiles, public.user_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON
  public.staff_profiles,
  public.patients,
  public.patient_contacts,
  public.patient_addresses,
  public.patient_emergency_contacts,
  public.patient_allergies,
  public.patient_medical_histories,
  public.patient_consents,
  public.appointments,
  public.waiting_list_entries,
  public.clinical_encounters,
  public.clinical_notes,
  public.diagnoses,
  public.prescriptions,
  public.prescription_items,
  public.laboratory_orders,
  public.laboratory_order_items,
  public.laboratory_results,
  public.medical_attachments,
  public.document_metadata,
  public.data_retention_records,
  public.patient_insurance_policies,
  public.authorizations,
  public.guarantees_of_payment,
  public.invoices,
  public.invoice_items,
  public.insurance_claims,
  public.insurance_claim_items,
  public.claim_reconciliations,
  public.expenses,
  public.daily_reconciliations,
  public.international_enquiries,
  public.notifications,
  public.notification_deliveries
TO authenticated;

GRANT SELECT, INSERT ON
  public.clinical_record_amendments,
  public.eligibility_checks,
  public.payments,
  public.payment_allocations,
  public.refunds,
  public.financial_transactions,
  public.claim_documents,
  public.claim_payments
TO authenticated;

-- Governance & CMS tables editable only by authorized admin/manager roles (enforced via RLS)
GRANT INSERT, UPDATE ON
  public.specialties,
  public.services,
  public.doctors,
  public.doctor_specialties,
  public.doctor_services,
  public.clinic_schedules,
  public.doctor_schedules,
  public.doctor_leaves,
  public.holidays,
  public.appointment_types,
  public.insurance_providers,
  public.insurance_plans,
  public.articles,
  public.faqs,
  public.system_settings,
  public.invitations,
  public.user_roles
TO authenticated;

GRANT DELETE ON
  public.doctor_leaves,
  public.holidays,
  public.doctor_specialties,
  public.doctor_services,
  public.user_roles
TO authenticated;

-- Never grant Data API access on `app_bootstrap_state` or `rate_limits` to anon/authenticated; server routes only via service_role.

-- ============================================================================
-- SECTION 2: Internal RLS Predicate Helpers (SECURITY DEFINER in unexposed `internal` schema)
-- Rationale: Prevents PostgreSQL 42P17 infinite recursion when RLS policies inspect `profiles`, `user_roles`, `doctors`, or `patients` ↔ `appointments`.
-- ============================================================================

CREATE OR REPLACE FUNCTION internal.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION internal.current_role_code()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.code
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.profile_id = p.id AND ur.is_primary = TRUE
  JOIN public.roles r ON r.id = ur.role_id
  WHERE p.id = auth.uid() AND p.is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION internal.has_permission(p_perm TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.profile_id = p.id AND ur.is_primary = TRUE
    JOIN public.roles r ON r.id = ur.role_id
    LEFT JOIN public.role_permissions rp ON rp.role_id = r.id
    LEFT JOIN public.permissions perm ON perm.id = rp.permission_id
    WHERE p.id = auth.uid()
      AND p.is_active = TRUE
      AND (r.code = 'super_admin' OR perm.code = p_perm)
  );
$$;

CREATE OR REPLACE FUNCTION internal.current_doctor_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT d.id
  FROM public.doctors d
  JOIN public.profiles p ON p.id = d.profile_id
  WHERE d.profile_id = auth.uid() AND p.is_active = TRUE AND d.is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION internal.current_patient_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pt.id
  FROM public.patients pt
  JOIN public.profiles p ON p.id = pt.profile_id
  WHERE pt.profile_id = auth.uid() AND p.is_active = TRUE AND pt.archived_at IS NULL
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION internal.doctor_can_access_patient(p_patient_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN internal.current_role_code() = 'super_admin' THEN TRUE
    WHEN internal.current_role_code() <> 'doctor' THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.doctors d
      WHERE d.id = internal.current_doctor_id()
        AND (
          EXISTS (SELECT 1 FROM public.appointments a WHERE a.doctor_id = d.id AND a.patient_id = p_patient_id)
          OR EXISTS (SELECT 1 FROM public.clinical_encounters e WHERE e.doctor_id = d.id AND e.patient_id = p_patient_id)
          OR EXISTS (SELECT 1 FROM public.laboratory_orders l WHERE l.doctor_id = d.id AND l.patient_id = p_patient_id)
          OR EXISTS (SELECT 1 FROM public.prescriptions rx WHERE rx.doctor_id = d.id AND rx.patient_id = p_patient_id)
        )
    )
  END;
$$;

CREATE OR REPLACE FUNCTION internal.user_can_access_attachment(p_patient_id UUID, p_category TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role TEXT := internal.current_role_code();
BEGIN
  IF v_role IS NULL THEN
    RETURN FALSE;
  END IF;

  IF v_role = 'super_admin' THEN
    RETURN TRUE;
  END IF;

  IF v_role = 'patient' THEN
    RETURN internal.current_patient_id() = p_patient_id;
  END IF;

  IF v_role = 'doctor' THEN
    RETURN internal.has_permission('attachments:read') AND internal.doctor_can_access_patient(p_patient_id);
  END IF;

  IF v_role = 'insurance_coordinator' THEN
    RETURN internal.has_permission('attachments:read')
       AND p_category IN ('insurance_card', 'passport_id', 'gop_document');
  END IF;

  IF v_role = 'clinic_manager' THEN
    RETURN internal.has_permission('attachments:read')
       AND p_category IN ('insurance_card', 'passport_id', 'gop_document', 'other');
  END IF;

  -- Receptionist & Accountant have no automatic access to private clinical/medical attachments
  RETURN FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION internal.guard_profile_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role', 'supabase_auth_admin') OR internal.has_permission('admin:users') THEN
    RETURN NEW;
  END IF;

  IF NEW.mfa_enforced IS DISTINCT FROM OLD.mfa_enforced
     OR NEW.is_active IS DISTINCT FROM OLD.is_active
     OR NEW.branch_id IS DISTINCT FROM OLD.branch_id
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.requires_password_reset IS DISTINCT FROM OLD.requires_password_reset THEN
    RAISE EXCEPTION 'Only administrators may modify account status, branch assignment, email, or MFA enforcement'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_guard_sensitive ON public.profiles;
CREATE TRIGGER trg_profiles_guard_sensitive
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION internal.guard_profile_sensitive_columns();

REVOKE ALL ON FUNCTION internal.is_active_user() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION internal.current_role_code() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION internal.has_permission(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION internal.current_doctor_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION internal.current_patient_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION internal.doctor_can_access_patient(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION internal.user_can_access_attachment(UUID, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  internal.is_active_user(),
  internal.current_role_code(),
  internal.has_permission(TEXT),
  internal.current_doctor_id(),
  internal.current_patient_id(),
  internal.doctor_can_access_patient(UUID),
  internal.user_can_access_attachment(UUID, TEXT)
TO authenticated, service_role;

-- ============================================================================
-- SECTION 3: ENABLE ROW LEVEL SECURITY on EVERY Table in `public`
-- ============================================================================

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_bootstrap_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.specialties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_specialties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_emergency_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_allergies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_medical_histories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_cancellations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_reschedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waiting_list_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinical_encounters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinical_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinical_record_amendments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagnoses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laboratory_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laboratory_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laboratory_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medical_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_retention_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurance_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurance_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_insurance_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eligibility_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.authorizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guarantees_of_payment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurance_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurance_claim_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claim_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claim_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claim_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.international_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- SECTION 4: RLS Policies (Explicit `TO anon` / `TO authenticated`)
-- ============================================================================

-- 4.1 Public Catalog & CMS Policies
CREATE POLICY org_public_select ON public.organizations FOR SELECT TO anon, authenticated USING (is_active = TRUE);
CREATE POLICY branches_public_select ON public.branches FOR SELECT TO anon, authenticated USING (is_active = TRUE);
CREATE POLICY booking_sources_select ON public.booking_sources FOR SELECT TO anon, authenticated USING (is_active = TRUE);
CREATE POLICY appointment_types_select ON public.appointment_types FOR SELECT TO anon, authenticated USING (is_active = TRUE);

CREATE POLICY specialties_anon_select ON public.specialties FOR SELECT TO anon
  USING (is_active = TRUE);
CREATE POLICY specialties_auth_select ON public.specialties FOR SELECT TO authenticated
  USING (is_active = TRUE OR internal.has_permission('cms:manage'));
CREATE POLICY specialties_manage ON public.specialties FOR ALL TO authenticated
  USING (internal.has_permission('cms:manage'))
  WITH CHECK (internal.has_permission('cms:manage'));

CREATE POLICY services_anon_select ON public.services FOR SELECT TO anon
  USING (is_active = TRUE);
CREATE POLICY services_auth_select ON public.services FOR SELECT TO authenticated
  USING (is_active = TRUE OR internal.has_permission('cms:manage'));
CREATE POLICY services_manage ON public.services FOR ALL TO authenticated
  USING (internal.has_permission('cms:manage'))
  WITH CHECK (internal.has_permission('cms:manage'));

CREATE POLICY doctors_anon_select ON public.doctors FOR SELECT TO anon
  USING (is_active = TRUE AND is_publicly_listed = TRUE);
CREATE POLICY doctors_auth_select ON public.doctors FOR SELECT TO authenticated
  USING ((is_active = TRUE AND is_publicly_listed = TRUE) OR internal.has_permission('doctors:read') OR profile_id = auth.uid());
CREATE POLICY doctors_manage ON public.doctors FOR ALL TO authenticated
  USING (internal.has_permission('doctors:manage'))
  WITH CHECK (internal.has_permission('doctors:manage'));

CREATE POLICY doctor_specs_select ON public.doctor_specialties FOR SELECT TO anon, authenticated USING (TRUE);
CREATE POLICY doctor_specs_manage ON public.doctor_specialties FOR ALL TO authenticated
  USING (internal.has_permission('doctors:manage')) WITH CHECK (internal.has_permission('doctors:manage'));

CREATE POLICY doctor_services_anon_select ON public.doctor_services FOR SELECT TO anon USING (is_active = TRUE);
CREATE POLICY doctor_services_auth_select ON public.doctor_services FOR SELECT TO authenticated
  USING (is_active = TRUE OR internal.has_permission('doctors:manage'));
CREATE POLICY doctor_services_manage ON public.doctor_services FOR ALL TO authenticated
  USING (internal.has_permission('doctors:manage')) WITH CHECK (internal.has_permission('doctors:manage'));

CREATE POLICY clinic_schedules_select ON public.clinic_schedules FOR SELECT TO anon, authenticated USING (TRUE);
CREATE POLICY clinic_schedules_manage ON public.clinic_schedules FOR ALL TO authenticated
  USING (internal.has_permission('admin:settings')) WITH CHECK (internal.has_permission('admin:settings'));

CREATE POLICY doctor_schedules_anon_select ON public.doctor_schedules FOR SELECT TO anon USING (is_active = TRUE);
CREATE POLICY doctor_schedules_auth_select ON public.doctor_schedules FOR SELECT TO authenticated
  USING (is_active = TRUE OR internal.has_permission('doctors:read'));
CREATE POLICY doctor_schedules_manage ON public.doctor_schedules FOR ALL TO authenticated
  USING (internal.has_permission('doctors:manage')) WITH CHECK (internal.has_permission('doctors:manage'));

CREATE POLICY doctor_leaves_select ON public.doctor_leaves FOR SELECT TO anon, authenticated USING (TRUE);
CREATE POLICY doctor_leaves_manage ON public.doctor_leaves FOR ALL TO authenticated
  USING (internal.has_permission('doctors:manage')) WITH CHECK (internal.has_permission('doctors:manage'));

CREATE POLICY holidays_select ON public.holidays FOR SELECT TO anon, authenticated USING (TRUE);
CREATE POLICY holidays_manage ON public.holidays FOR ALL TO authenticated
  USING (internal.has_permission('admin:settings')) WITH CHECK (internal.has_permission('admin:settings'));

CREATE POLICY articles_anon_select ON public.articles FOR SELECT TO anon
  USING (is_published = TRUE);
CREATE POLICY articles_auth_select ON public.articles FOR SELECT TO authenticated
  USING (is_published = TRUE OR internal.has_permission('cms:manage'));
CREATE POLICY articles_manage ON public.articles FOR ALL TO authenticated
  USING (internal.has_permission('cms:manage')) WITH CHECK (internal.has_permission('cms:manage'));

CREATE POLICY faqs_anon_select ON public.faqs FOR SELECT TO anon
  USING (is_published = TRUE);
CREATE POLICY faqs_auth_select ON public.faqs FOR SELECT TO authenticated
  USING (is_published = TRUE OR internal.has_permission('cms:manage'));
CREATE POLICY faqs_manage ON public.faqs FOR ALL TO authenticated
  USING (internal.has_permission('cms:manage')) WITH CHECK (internal.has_permission('cms:manage'));

CREATE POLICY system_settings_anon_select ON public.system_settings FOR SELECT TO anon
  USING (is_public = TRUE);
CREATE POLICY system_settings_auth_select ON public.system_settings FOR SELECT TO authenticated
  USING (is_public = TRUE OR internal.has_permission('admin:settings') OR internal.has_permission('dashboard:view'));
CREATE POLICY system_settings_manage ON public.system_settings FOR ALL TO authenticated
  USING (internal.has_permission('admin:settings')) WITH CHECK (internal.has_permission('admin:settings'));

-- 4.2 RBAC, Profiles, Sessions & Invitations
CREATE POLICY roles_select ON public.roles FOR SELECT TO authenticated USING (internal.is_active_user());
CREATE POLICY permissions_select ON public.permissions FOR SELECT TO authenticated USING (internal.is_active_user());
CREATE POLICY role_permissions_select ON public.role_permissions FOR SELECT TO authenticated USING (internal.is_active_user());

CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR internal.has_permission('admin:users') OR internal.has_permission('doctors:read'));
CREATE POLICY profiles_self_update ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() AND is_active = TRUE)
  WITH CHECK (id = auth.uid() AND is_active = TRUE);
CREATE POLICY profiles_admin_update ON public.profiles FOR UPDATE TO authenticated
  USING (internal.has_permission('admin:users'))
  WITH CHECK (internal.has_permission('admin:users'));

CREATE POLICY staff_profiles_select ON public.staff_profiles FOR SELECT TO authenticated
  USING (profile_id = auth.uid() OR internal.has_permission('admin:users'));
CREATE POLICY staff_profiles_manage ON public.staff_profiles FOR ALL TO authenticated
  USING (internal.has_permission('admin:users')) WITH CHECK (internal.has_permission('admin:users'));

CREATE POLICY user_roles_select ON public.user_roles FOR SELECT TO authenticated
  USING (profile_id = auth.uid() OR internal.has_permission('admin:users'));
CREATE POLICY user_roles_admin_manage ON public.user_roles FOR ALL TO authenticated
  USING (internal.current_role_code() = 'super_admin')
  WITH CHECK (internal.current_role_code() = 'super_admin');

CREATE POLICY user_sessions_select ON public.user_sessions FOR SELECT TO authenticated
  USING (profile_id = auth.uid() OR internal.has_permission('admin:users'));
CREATE POLICY user_sessions_revoke ON public.user_sessions FOR UPDATE TO authenticated
  USING (profile_id = auth.uid() OR internal.has_permission('admin:users'))
  WITH CHECK (profile_id = auth.uid() OR internal.has_permission('admin:users'));

CREATE POLICY invitations_admin_manage ON public.invitations FOR ALL TO authenticated
  USING (internal.current_role_code() = 'super_admin')
  WITH CHECK (internal.current_role_code() = 'super_admin');

-- 4.3 Patients & Sub-tables (Strict Patient Self-Isolation + Doctor Assignment + Non-Clinical Staff Restrictions)
CREATE POLICY patients_select ON public.patients FOR SELECT TO authenticated
  USING (
    profile_id = auth.uid()
    OR (internal.current_role_code() = 'doctor' AND internal.doctor_can_access_patient(id))
    OR (internal.current_role_code() <> 'doctor' AND internal.has_permission('patients:read'))
  );
CREATE POLICY patients_insert ON public.patients FOR INSERT TO authenticated
  WITH CHECK (internal.has_permission('patients:write'));
CREATE POLICY patients_update ON public.patients FOR UPDATE TO authenticated
  USING (internal.has_permission('patients:write'))
  WITH CHECK (
    internal.has_permission('patients:write')
    AND (
      internal.current_role_code() IN ('super_admin', 'clinic_manager', 'receptionist')
    )
  );

CREATE POLICY patient_profiles_select ON public.patient_profiles FOR SELECT TO authenticated
  USING (profile_id = auth.uid() OR internal.has_permission('patients:read'));

-- Demographics / Consents (patient own or authorized non-doctor/assigned-doctor staff)
CREATE POLICY patient_contacts_select ON public.patient_contacts FOR SELECT TO authenticated
  USING (patient_id = internal.current_patient_id() OR (internal.current_role_code() = 'doctor' AND internal.doctor_can_access_patient(patient_id)) OR (internal.current_role_code() <> 'doctor' AND internal.has_permission('patients:read')));
CREATE POLICY patient_contacts_write ON public.patient_contacts FOR ALL TO authenticated
  USING (internal.has_permission('patients:write')) WITH CHECK (internal.has_permission('patients:write'));

CREATE POLICY patient_addresses_select ON public.patient_addresses FOR SELECT TO authenticated
  USING (patient_id = internal.current_patient_id() OR (internal.current_role_code() = 'doctor' AND internal.doctor_can_access_patient(patient_id)) OR (internal.current_role_code() <> 'doctor' AND internal.has_permission('patients:read')));
CREATE POLICY patient_addresses_write ON public.patient_addresses FOR ALL TO authenticated
  USING (internal.has_permission('patients:write')) WITH CHECK (internal.has_permission('patients:write'));

CREATE POLICY patient_emergency_select ON public.patient_emergency_contacts FOR SELECT TO authenticated
  USING (patient_id = internal.current_patient_id() OR (internal.current_role_code() = 'doctor' AND internal.doctor_can_access_patient(patient_id)) OR (internal.current_role_code() <> 'doctor' AND internal.has_permission('patients:read')));
CREATE POLICY patient_emergency_write ON public.patient_emergency_contacts FOR ALL TO authenticated
  USING (internal.has_permission('patients:write')) WITH CHECK (internal.has_permission('patients:write'));

CREATE POLICY patient_consents_select ON public.patient_consents FOR SELECT TO authenticated
  USING (patient_id = internal.current_patient_id() OR internal.has_permission('patients:read'));
CREATE POLICY patient_consents_write ON public.patient_consents FOR INSERT TO authenticated
  WITH CHECK (patient_id = internal.current_patient_id() OR internal.has_permission('patients:write'));

-- Allergies & Medical History (CLINICAL ONLY: Receptionist/Accountant/Insurance NEVER see clinical histories!)
CREATE POLICY patient_allergies_select ON public.patient_allergies FOR SELECT TO authenticated
  USING (
    patient_id = internal.current_patient_id()
    OR (internal.has_permission('emr:read') AND internal.doctor_can_access_patient(patient_id))
  );
CREATE POLICY patient_allergies_write ON public.patient_allergies FOR ALL TO authenticated
  USING (internal.has_permission('emr:write') AND internal.doctor_can_access_patient(patient_id))
  WITH CHECK (internal.has_permission('emr:write') AND internal.doctor_can_access_patient(patient_id));

CREATE POLICY patient_med_history_select ON public.patient_medical_histories FOR SELECT TO authenticated
  USING (
    patient_id = internal.current_patient_id()
    OR (internal.has_permission('emr:read') AND internal.doctor_can_access_patient(patient_id))
  );
CREATE POLICY patient_med_history_write ON public.patient_medical_histories FOR ALL TO authenticated
  USING (internal.has_permission('emr:write') AND internal.doctor_can_access_patient(patient_id))
  WITH CHECK (internal.has_permission('emr:write') AND internal.doctor_can_access_patient(patient_id));

-- 4.4 Appointments & Queues
CREATE POLICY appointments_select ON public.appointments FOR SELECT TO authenticated
  USING (
    patient_id = internal.current_patient_id()
    OR (internal.current_role_code() = 'doctor' AND doctor_id = internal.current_doctor_id())
    OR (internal.current_role_code() <> 'doctor' AND internal.has_permission('appointments:read'))
  );
CREATE POLICY appointments_insert ON public.appointments FOR INSERT TO authenticated
  WITH CHECK (
    patient_id = internal.current_patient_id()
    OR internal.has_permission('appointments:write')
  );
CREATE POLICY appointments_update ON public.appointments FOR UPDATE TO authenticated
  USING (
    patient_id = internal.current_patient_id()
    OR internal.has_permission('appointments:write')
  )
  WITH CHECK (
    patient_id = internal.current_patient_id()
    OR internal.has_permission('appointments:write')
  );

CREATE POLICY appt_history_select ON public.appointment_status_history FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_id
        AND (a.patient_id = internal.current_patient_id() OR internal.has_permission('appointments:read'))
    )
  );
CREATE POLICY appt_cancel_select ON public.appointment_cancellations FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_id
        AND (a.patient_id = internal.current_patient_id() OR internal.has_permission('appointments:read'))
    )
  );
CREATE POLICY appt_reschedule_select ON public.appointment_reschedules FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = original_appointment_id
        AND (a.patient_id = internal.current_patient_id() OR internal.has_permission('appointments:read'))
    )
  );

CREATE POLICY waiting_list_select ON public.waiting_list_entries FOR SELECT TO authenticated
  USING (
    patient_id = internal.current_patient_id()
    OR (internal.current_role_code() = 'doctor' AND doctor_id = internal.current_doctor_id())
    OR (internal.current_role_code() <> 'doctor' AND internal.has_permission('appointments:read'))
  );
CREATE POLICY waiting_list_write ON public.waiting_list_entries FOR ALL TO authenticated
  USING (internal.has_permission('appointments:write')) WITH CHECK (internal.has_permission('appointments:write'));

-- 4.5 EMR, Prescriptions, Laboratory & Attachments (Strict Clinical Privacy)
CREATE POLICY encounters_select ON public.clinical_encounters FOR SELECT TO authenticated
  USING (internal.has_permission('emr:read') AND internal.doctor_can_access_patient(patient_id));
CREATE POLICY encounters_insert ON public.clinical_encounters FOR INSERT TO authenticated
  WITH CHECK (
    internal.has_permission('emr:write')
    AND internal.doctor_can_access_patient(patient_id)
    AND (internal.current_role_code() = 'super_admin' OR doctor_id = internal.current_doctor_id())
  );
CREATE POLICY encounters_update ON public.clinical_encounters FOR UPDATE TO authenticated
  USING (internal.has_permission('emr:write') AND internal.doctor_can_access_patient(patient_id))
  WITH CHECK (internal.has_permission('emr:write') AND internal.doctor_can_access_patient(patient_id));

CREATE POLICY clinical_notes_select ON public.clinical_notes FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clinical_encounters e
      WHERE e.id = encounter_id AND internal.has_permission('emr:read') AND internal.doctor_can_access_patient(e.patient_id)
    )
  );
CREATE POLICY clinical_notes_insert ON public.clinical_notes FOR INSERT TO authenticated
  WITH CHECK (
    author_profile_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.clinical_encounters e
      WHERE e.id = encounter_id AND internal.has_permission('emr:write') AND internal.doctor_can_access_patient(e.patient_id)
    )
  );

CREATE POLICY clinical_amendments_select ON public.clinical_record_amendments FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clinical_encounters e
      WHERE e.id = encounter_id AND internal.has_permission('emr:read') AND internal.doctor_can_access_patient(e.patient_id)
    )
  );
CREATE POLICY clinical_amendments_insert ON public.clinical_record_amendments FOR INSERT TO authenticated
  WITH CHECK (
    author_profile_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.clinical_encounters e
      WHERE e.id = encounter_id AND internal.has_permission('emr:write') AND internal.doctor_can_access_patient(e.patient_id)
    )
  );

CREATE POLICY diagnoses_select ON public.diagnoses FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clinical_encounters e
      WHERE e.id = encounter_id AND internal.has_permission('emr:read') AND internal.doctor_can_access_patient(e.patient_id)
    )
  );
CREATE POLICY diagnoses_insert ON public.diagnoses FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.clinical_encounters e
      WHERE e.id = encounter_id AND internal.has_permission('emr:write') AND internal.doctor_can_access_patient(e.patient_id)
    )
  );

CREATE POLICY prescriptions_select ON public.prescriptions FOR SELECT TO authenticated
  USING (
    patient_id = internal.current_patient_id()
    OR (internal.has_permission('emr:read') AND internal.doctor_can_access_patient(patient_id))
  );
CREATE POLICY prescriptions_insert ON public.prescriptions FOR INSERT TO authenticated
  WITH CHECK (
    internal.has_permission('prescriptions:write')
    AND internal.doctor_can_access_patient(patient_id)
    AND (internal.current_role_code() = 'super_admin' OR doctor_id = internal.current_doctor_id())
  );

CREATE POLICY prescription_items_select ON public.prescription_items FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.prescriptions rx
      WHERE rx.id = prescription_id
        AND (rx.patient_id = internal.current_patient_id() OR (internal.has_permission('emr:read') AND internal.doctor_can_access_patient(rx.patient_id)))
    )
  );
CREATE POLICY prescription_items_insert ON public.prescription_items FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.prescriptions rx
      WHERE rx.id = prescription_id
        AND internal.has_permission('prescriptions:write')
        AND internal.doctor_can_access_patient(rx.patient_id)
    )
  );

CREATE POLICY lab_orders_select ON public.laboratory_orders FOR SELECT TO authenticated
  USING (
    patient_id = internal.current_patient_id()
    OR internal.has_permission('lab:results_write')
    OR (internal.has_permission('emr:read') AND internal.doctor_can_access_patient(patient_id))
  );
CREATE POLICY lab_orders_insert ON public.laboratory_orders FOR INSERT TO authenticated
  WITH CHECK (
    internal.has_permission('lab:order')
    AND internal.doctor_can_access_patient(patient_id)
  );
CREATE POLICY lab_orders_update ON public.laboratory_orders FOR UPDATE TO authenticated
  USING (internal.has_permission('lab:results_write') OR (internal.has_permission('emr:write') AND internal.doctor_can_access_patient(patient_id)))
  WITH CHECK (internal.has_permission('lab:results_write') OR (internal.has_permission('emr:write') AND internal.doctor_can_access_patient(patient_id)));

CREATE POLICY lab_order_items_select ON public.laboratory_order_items FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.laboratory_orders lo
      WHERE lo.id = lab_order_id
        AND (lo.patient_id = internal.current_patient_id() OR internal.has_permission('lab:results_write') OR (internal.has_permission('emr:read') AND internal.doctor_can_access_patient(lo.patient_id)))
    )
  );

CREATE POLICY lab_results_select ON public.laboratory_results FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.laboratory_orders lo
      WHERE lo.id = lab_order_id
        AND (lo.patient_id = internal.current_patient_id() OR internal.has_permission('lab:results_write') OR (internal.has_permission('emr:read') AND internal.doctor_can_access_patient(lo.patient_id)))
    )
  );
CREATE POLICY lab_results_insert ON public.laboratory_results FOR INSERT TO authenticated
  WITH CHECK (internal.has_permission('lab:results_write'));

-- Attachments & Document Metadata
CREATE POLICY medical_attachments_select ON public.medical_attachments FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND internal.user_can_access_attachment(patient_id, category));
CREATE POLICY medical_attachments_insert ON public.medical_attachments FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND (
      (patient_id = internal.current_patient_id() AND category IN ('insurance_card', 'passport_id', 'clinical_report', 'lab_result', 'other'))
      OR (internal.has_permission('attachments:write') AND (internal.current_role_code() <> 'doctor' OR internal.doctor_can_access_patient(patient_id)))
    )
  );
CREATE POLICY medical_attachments_update ON public.medical_attachments FOR UPDATE TO authenticated
  USING (internal.has_permission('attachments:write'))
  WITH CHECK (internal.has_permission('attachments:write'));

CREATE POLICY document_metadata_select ON public.document_metadata FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.medical_attachments ma
      WHERE ma.id = attachment_id AND ma.deleted_at IS NULL AND internal.user_can_access_attachment(ma.patient_id, ma.category)
    )
  );
CREATE POLICY document_metadata_write ON public.document_metadata FOR ALL TO authenticated
  USING (internal.has_permission('attachments:write')) WITH CHECK (internal.has_permission('attachments:write'));

CREATE POLICY data_retention_manage ON public.data_retention_records FOR ALL TO authenticated
  USING (internal.current_role_code() IN ('super_admin', 'clinic_manager'))
  WITH CHECK (internal.current_role_code() IN ('super_admin', 'clinic_manager'));

-- 4.6 Insurance & International Desk
CREATE POLICY ins_providers_anon_select ON public.insurance_providers FOR SELECT TO anon
  USING (approval_status = 'approved' AND publicly_listed = TRUE);
CREATE POLICY ins_providers_auth_select ON public.insurance_providers FOR SELECT TO authenticated
  USING ((approval_status = 'approved' AND publicly_listed = TRUE) OR internal.has_permission('insurance:read') OR internal.has_permission('billing:read'));
CREATE POLICY ins_providers_manage ON public.insurance_providers FOR ALL TO authenticated
  USING (internal.has_permission('insurance:write')) WITH CHECK (internal.has_permission('insurance:write'));

CREATE POLICY ins_plans_anon_select ON public.insurance_plans FOR SELECT TO anon USING (is_active = TRUE);
CREATE POLICY ins_plans_auth_select ON public.insurance_plans FOR SELECT TO authenticated
  USING (is_active = TRUE OR internal.has_permission('insurance:read'));
CREATE POLICY ins_plans_manage ON public.insurance_plans FOR ALL TO authenticated
  USING (internal.has_permission('insurance:write')) WITH CHECK (internal.has_permission('insurance:write'));

CREATE POLICY patient_policies_select ON public.patient_insurance_policies FOR SELECT TO authenticated
  USING (patient_id = internal.current_patient_id() OR internal.has_permission('insurance:read') OR internal.has_permission('billing:read'));
CREATE POLICY patient_policies_write ON public.patient_insurance_policies FOR ALL TO authenticated
  USING (internal.has_permission('insurance:write')) WITH CHECK (internal.has_permission('insurance:write'));

CREATE POLICY eligibility_checks_select ON public.eligibility_checks FOR SELECT TO authenticated
  USING (internal.has_permission('insurance:read'));
CREATE POLICY eligibility_checks_insert ON public.eligibility_checks FOR INSERT TO authenticated
  WITH CHECK (internal.has_permission('insurance:write') AND verified_by = auth.uid());

CREATE POLICY authorizations_select ON public.authorizations FOR SELECT TO authenticated
  USING (internal.has_permission('insurance:read'));
CREATE POLICY authorizations_write ON public.authorizations FOR ALL TO authenticated
  USING (internal.has_permission('insurance:write')) WITH CHECK (internal.has_permission('insurance:write'));

CREATE POLICY gop_select ON public.guarantees_of_payment FOR SELECT TO authenticated
  USING (internal.has_permission('insurance:read'));
CREATE POLICY gop_write ON public.guarantees_of_payment FOR ALL TO authenticated
  USING (internal.has_permission('insurance:write')) WITH CHECK (internal.has_permission('insurance:write'));

CREATE POLICY ins_claims_select ON public.insurance_claims FOR SELECT TO authenticated
  USING (internal.has_permission('insurance:read') OR internal.has_permission('billing:reconcile'));
CREATE POLICY ins_claims_write ON public.insurance_claims FOR ALL TO authenticated
  USING (internal.has_permission('insurance:write')) WITH CHECK (internal.has_permission('insurance:write'));

CREATE POLICY ins_claim_items_select ON public.insurance_claim_items FOR SELECT TO authenticated
  USING (internal.has_permission('insurance:read') OR internal.has_permission('billing:reconcile'));
CREATE POLICY ins_claim_items_write ON public.insurance_claim_items FOR ALL TO authenticated
  USING (internal.has_permission('insurance:write')) WITH CHECK (internal.has_permission('insurance:write'));

CREATE POLICY claim_docs_select ON public.claim_documents FOR SELECT TO authenticated
  USING (internal.has_permission('insurance:read'));
CREATE POLICY claim_docs_insert ON public.claim_documents FOR INSERT TO authenticated
  WITH CHECK (internal.has_permission('insurance:write') AND attached_by = auth.uid());

CREATE POLICY claim_payments_select ON public.claim_payments FOR SELECT TO authenticated
  USING (internal.has_permission('insurance:read') OR internal.has_permission('billing:reconcile'));
CREATE POLICY claim_payments_insert ON public.claim_payments FOR INSERT TO authenticated
  WITH CHECK (internal.has_permission('insurance:write') OR internal.has_permission('billing:reconcile'));

CREATE POLICY claim_reconciliations_select ON public.claim_reconciliations FOR SELECT TO authenticated
  USING (internal.has_permission('insurance:read') OR internal.has_permission('billing:reconcile'));
CREATE POLICY claim_reconciliations_write ON public.claim_reconciliations FOR ALL TO authenticated
  USING (internal.has_permission('billing:reconcile')) WITH CHECK (internal.has_permission('billing:reconcile'));

-- 4.7 Billing & Finance (Patients see ONLY own invoices; Doctors cannot view financial tables)
CREATE POLICY fin_categories_select ON public.financial_categories FOR SELECT TO authenticated
  USING (internal.has_permission('billing:read') OR internal.has_permission('expenses:write'));

CREATE POLICY invoices_select ON public.invoices FOR SELECT TO authenticated
  USING (
    patient_id = internal.current_patient_id()
    OR internal.has_permission('billing:read')
    OR internal.has_permission('billing:reconcile')
  );
CREATE POLICY invoices_write ON public.invoices FOR ALL TO authenticated
  USING (internal.has_permission('billing:write')) WITH CHECK (internal.has_permission('billing:write'));

CREATE POLICY invoice_items_select ON public.invoice_items FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
        AND (inv.patient_id = internal.current_patient_id() OR internal.has_permission('billing:read') OR internal.has_permission('billing:reconcile'))
    )
  );
CREATE POLICY invoice_items_write ON public.invoice_items FOR ALL TO authenticated
  USING (internal.has_permission('billing:write')) WITH CHECK (internal.has_permission('billing:write'));

CREATE POLICY payments_select ON public.payments FOR SELECT TO authenticated
  USING (
    internal.has_permission('billing:read')
    OR internal.has_permission('billing:reconcile')
    OR EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id AND inv.patient_id = internal.current_patient_id()
    )
  );
CREATE POLICY payments_insert ON public.payments FOR INSERT TO authenticated
  WITH CHECK (internal.has_permission('billing:write') AND received_by = auth.uid());

CREATE POLICY payment_allocations_select ON public.payment_allocations FOR SELECT TO authenticated
  USING (internal.has_permission('billing:read') OR internal.has_permission('billing:reconcile'));
CREATE POLICY payment_allocations_insert ON public.payment_allocations FOR INSERT TO authenticated
  WITH CHECK (internal.has_permission('billing:write'));

CREATE POLICY refunds_select ON public.refunds FOR SELECT TO authenticated
  USING (internal.has_permission('billing:read') OR internal.has_permission('billing:reconcile'));
CREATE POLICY refunds_insert ON public.refunds FOR INSERT TO authenticated
  WITH CHECK (internal.has_permission('billing:refund') AND processed_by = auth.uid());

CREATE POLICY expenses_select ON public.expenses FOR SELECT TO authenticated
  USING (internal.has_permission('expenses:write') OR internal.has_permission('billing:reconcile'));
CREATE POLICY expenses_write ON public.expenses FOR ALL TO authenticated
  USING (internal.has_permission('expenses:write')) WITH CHECK (internal.has_permission('expenses:write'));

CREATE POLICY financial_tx_select ON public.financial_transactions FOR SELECT TO authenticated
  USING (internal.has_permission('billing:read') OR internal.has_permission('billing:reconcile'));
CREATE POLICY financial_tx_insert ON public.financial_transactions FOR INSERT TO authenticated
  WITH CHECK ((internal.has_permission('billing:write') OR internal.has_permission('expenses:write')) AND recorded_by = auth.uid());

CREATE POLICY daily_reconciliations_select ON public.daily_reconciliations FOR SELECT TO authenticated
  USING (internal.has_permission('billing:reconcile'));
CREATE POLICY daily_reconciliations_write ON public.daily_reconciliations FOR ALL TO authenticated
  USING (internal.has_permission('billing:reconcile')) WITH CHECK (internal.has_permission('billing:reconcile'));

-- 4.8 International Enquiries, Notifications & Audit
CREATE POLICY intl_enquiries_select ON public.international_enquiries FOR SELECT TO authenticated
  USING (internal.has_permission('international:manage') OR internal.has_permission('dashboard:view'));
CREATE POLICY intl_enquiries_update ON public.international_enquiries FOR UPDATE TO authenticated
  USING (internal.has_permission('international:manage')) WITH CHECK (internal.has_permission('international:manage'));

CREATE POLICY notif_templates_select ON public.notification_templates FOR SELECT TO authenticated
  USING (internal.has_permission('notifications:send'));

CREATE POLICY notifications_select ON public.notifications FOR SELECT TO authenticated
  USING (patient_id = internal.current_patient_id() OR internal.has_permission('notifications:send'));
CREATE POLICY notifications_write ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (internal.has_permission('notifications:send'));

CREATE POLICY notif_deliveries_select ON public.notification_deliveries FOR SELECT TO authenticated
  USING (internal.has_permission('notifications:send'));
CREATE POLICY notif_deliveries_write ON public.notification_deliveries FOR INSERT TO authenticated
  WITH CHECK (internal.has_permission('notifications:send'));

CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO authenticated
  USING (internal.has_permission('audit:read'));
