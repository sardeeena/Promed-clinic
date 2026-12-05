-- Migration 0008: Atomic patient portal registration
-- A self-registration must never attach an unverified phone number to an existing clinic record.
-- All relational records are created in one PostgreSQL transaction after Auth creates the identity.

CREATE OR REPLACE FUNCTION public.register_patient_portal_account(
  p_profile_id UUID,
  p_branch_id UUID,
  p_email TEXT,
  p_full_name TEXT,
  p_phone TEXT,
  p_phone_normalized TEXT,
  p_preferred_language TEXT,
  p_ip_address INET
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_patient_id UUID;
  v_patient_role_id UUID;
  v_patient_number TEXT;
BEGIN
  IF p_profile_id IS NULL OR p_branch_id IS NULL
     OR NULLIF(BTRIM(p_email), '') IS NULL
     OR NULLIF(BTRIM(p_full_name), '') IS NULL
     OR NULLIF(BTRIM(p_phone), '') IS NULL
     OR NULLIF(BTRIM(p_phone_normalized), '') IS NULL
     OR p_preferred_language NOT IN ('ar', 'en') THEN
    RAISE EXCEPTION 'Invalid patient portal registration data'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE u.id = p_profile_id AND LOWER(u.email) = LOWER(BTRIM(p_email))
  ) THEN
    RAISE EXCEPTION 'Auth identity does not match registration email'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  SELECT r.id INTO v_patient_role_id
  FROM public.roles r
  WHERE r.code = 'patient';

  IF v_patient_role_id IS NULL THEN
    RAISE EXCEPTION 'Patient role is not configured'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  v_patient_number := 'PRM-P-' || LPAD(NEXTVAL('public.seq_patient_number')::TEXT, 5, '0');

  INSERT INTO public.profiles (
    id, branch_id, email, full_name_en, full_name_ar, phone, preferred_language, is_active, mfa_enforced
  ) VALUES (
    p_profile_id, p_branch_id, LOWER(BTRIM(p_email)), BTRIM(p_full_name), BTRIM(p_full_name),
    BTRIM(p_phone), p_preferred_language, TRUE, FALSE
  );

  INSERT INTO public.patients (
    patient_number, profile_id, branch_id, full_name, phone, phone_normalized, email,
    preferred_language, created_by
  ) VALUES (
    v_patient_number, p_profile_id, p_branch_id, BTRIM(p_full_name), BTRIM(p_phone),
    BTRIM(p_phone_normalized), LOWER(BTRIM(p_email)), p_preferred_language, p_profile_id
  )
  RETURNING id INTO v_patient_id;

  INSERT INTO public.patient_profiles (
    profile_id, patient_id, portal_terms_accepted_at
  ) VALUES (
    p_profile_id, v_patient_id, NOW()
  );

  INSERT INTO public.patient_medical_histories (patient_id)
  VALUES (v_patient_id);

  INSERT INTO public.patient_consents (
    patient_id, consent_type, consent_version, granted, captured_by, ip_address
  ) VALUES (
    v_patient_id, 'portal_access', 'v1', TRUE, p_profile_id, p_ip_address
  );

  INSERT INTO public.user_roles (profile_id, role_id, branch_id, is_primary)
  VALUES (p_profile_id, v_patient_role_id, p_branch_id, TRUE);

  RETURN v_patient_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_patient_portal_account(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INET)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_patient_portal_account(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INET)
  TO service_role;
