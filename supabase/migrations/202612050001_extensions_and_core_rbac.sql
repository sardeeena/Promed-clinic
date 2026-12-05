-- Migration 0001: Private Internal Schema, Organizations, RBAC, Profiles, Sessions, Invitations, Settings & Sequences
-- Target Timezone: Africa/Cairo for clinic local dates/times; UTC TIMESTAMPTZ for instant audit/event timestamps.
-- Uses built-in PostgreSQL core `gen_random_uuid()` (PostgreSQL 13+).

-- Private schema not exposed via Data API (PostgREST serves only `public`)
CREATE SCHEMA IF NOT EXISTS internal;
REVOKE ALL ON SCHEMA internal FROM PUBLIC;
REVOKE ALL ON SCHEMA internal FROM anon;
GRANT USAGE ON SCHEMA internal TO authenticated, service_role;

-- Sequence generators for deterministic, race-free clinic document & patient numbers
CREATE SEQUENCE IF NOT EXISTS public.seq_patient_number START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_appointment_ref START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_invoice_number START WITH 10001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_receipt_number START WITH 10001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_refund_number START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_prescription_number START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_lab_order_number START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_claim_number START WITH 10001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_intl_enquiry_ref START WITH 1001 INCREMENT BY 1;

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION internal.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- 1. Organization & Branches
CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  legal_entity_name TEXT,
  tax_registration_number TEXT,
  default_currency TEXT NOT NULL DEFAULT 'EGP' CHECK (default_currency IN ('EGP', 'USD', 'EUR', 'GBP')),
  default_timezone TEXT NOT NULL DEFAULT 'Africa/Cairo',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE TABLE public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  address_en TEXT NOT NULL,
  address_ar TEXT NOT NULL,
  phone_primary TEXT NOT NULL,
  phone_secondary TEXT,
  whatsapp_number TEXT,
  email TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Africa/Cairo',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_branches_updated_at
  BEFORE UPDATE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

-- 2. Roles & Permissions
CREATE TABLE public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (
    code IN (
      'super_admin',
      'clinic_manager',
      'receptionist',
      'doctor',
      'accountant',
      'insurance_coordinator',
      'patient'
    )
  ),
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  description TEXT,
  is_staff_role BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  description TEXT
);

CREATE TABLE public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- 3. Auth-linked Profiles, Staff Profiles, Patient Profiles, User Roles & Sessions
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  email TEXT NOT NULL UNIQUE,
  full_name_en TEXT NOT NULL,
  full_name_ar TEXT NOT NULL,
  phone TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'ar' CHECK (preferred_language IN ('ar', 'en')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  mfa_enforced BOOLEAN NOT NULL DEFAULT FALSE,
  requires_password_reset BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  deactivated_at TIMESTAMPTZ,
  deactivated_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE TABLE public.staff_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  employee_code TEXT UNIQUE,
  job_title_en TEXT,
  job_title_ar TEXT,
  department TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  hired_at DATE,
  terminated_at DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_staff_profiles_updated_at
  BEFORE UPDATE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (profile_id, role_id)
);

CREATE UNIQUE INDEX idx_user_roles_one_primary
  ON public.user_roles(profile_id)
  WHERE is_primary = TRUE;

CREATE TABLE public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_token_jti TEXT NOT NULL UNIQUE,
  aal_level TEXT NOT NULL DEFAULT 'aal1' CHECK (aal_level IN ('aal1', 'aal2')),
  ip_address TEXT,
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_sessions_profile_active
  ON public.user_sessions(profile_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE public.invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  email TEXT NOT NULL,
  full_name_en TEXT NOT NULL,
  full_name_ar TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_invitations_email ON public.invitations(LOWER(email));

-- 4. One-Time Controlled Super Admin Bootstrap Lock (single-row invariant)
CREATE TABLE public.app_bootstrap_state (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  super_admin_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  claimed_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  claimed_at TIMESTAMPTZ,
  locked_reason TEXT
);

INSERT INTO public.app_bootstrap_state (id, super_admin_claimed)
VALUES (1, FALSE)
ON CONFLICT (id) DO NOTHING;

-- 5. System & Clinic Settings (replaces SQLite clinic_settings cleanly with public flag)
CREATE TABLE public.system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending_confirmation'
    CHECK (verification_status IN ('pending_confirmation', 'confirmed')),
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_system_settings_updated_at
  BEFORE UPDATE ON public.system_settings
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

-- 6. Custom Access Token Hook (Supabase Auth server hook)
-- Injects trusted DB-backed `app_metadata.role_code` and `app_metadata.is_active` into issued JWTs.
-- Client users cannot modify `app_metadata`. Never uses user-editable `user_metadata`.
CREATE OR REPLACE FUNCTION internal.custom_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_claims JSONB;
  v_app_meta JSONB;
  v_role_code TEXT;
  v_branch_id UUID;
  v_is_active BOOLEAN;
BEGIN
  v_user_id := NULLIF(event->>'user_id', '')::UUID;
  v_claims := COALESCE(event->'claims', '{}'::jsonb);

  IF v_user_id IS NULL THEN
    RETURN event;
  END IF;

  SELECT
    r.code,
    COALESCE(ur.branch_id, p.branch_id),
    p.is_active
  INTO v_role_code, v_branch_id, v_is_active
  FROM public.profiles p
  LEFT JOIN public.user_roles ur
    ON ur.profile_id = p.id AND ur.is_primary = TRUE
  LEFT JOIN public.roles r
    ON r.id = ur.role_id
  WHERE p.id = v_user_id;

  v_app_meta := COALESCE(v_claims->'app_metadata', '{}'::jsonb);

  IF v_role_code IS NOT NULL THEN
    v_app_meta := jsonb_set(v_app_meta, '{role_code}', to_jsonb(v_role_code), TRUE);
  END IF;
  IF v_branch_id IS NOT NULL THEN
    v_app_meta := jsonb_set(v_app_meta, '{branch_id}', to_jsonb(v_branch_id::TEXT), TRUE);
  END IF;
  IF v_is_active IS NOT NULL THEN
    v_app_meta := jsonb_set(v_app_meta, '{is_active}', to_jsonb(v_is_active), TRUE);
  END IF;

  v_claims := jsonb_set(v_claims, '{app_metadata}', v_app_meta, TRUE);
  RETURN jsonb_set(event, '{claims}', v_claims, TRUE);
END;
$$;

REVOKE ALL ON FUNCTION internal.custom_access_token_hook(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION internal.custom_access_token_hook(jsonb) TO supabase_auth_admin, service_role;
