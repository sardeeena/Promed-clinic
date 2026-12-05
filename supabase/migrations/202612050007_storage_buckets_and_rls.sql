-- Migration 0007: Private Supabase Storage Buckets, Storage Object RLS Policies & Realtime Publication

-- 1. Provision 5 Private Buckets (No public URLs; strict 10 MiB limit and allowed MIME types)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('medical-records', 'medical-records', FALSE, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('prescriptions', 'prescriptions', FALSE, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('lab-reports', 'lab-reports', FALSE, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('insurance-docs', 'insurance-docs', FALSE, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('clinical-attachments', 'clinical-attachments', FALSE, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = FALSE,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

-- 2. Storage Bucket & Object Access Helper
-- Object path convention MUST be: <patient_uuid>/<category>/<attachment_uuid>_<safe_filename>
-- Rejects path traversal (`..`, leading `/`), enforces bucket-to-category mapping, and enforces role/ownership rules.
CREATE OR REPLACE FUNCTION internal.can_access_storage_object(
  p_bucket_id TEXT,
  p_object_name TEXT,
  p_operation TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_segments TEXT[];
  v_patient_uuid UUID;
  v_category TEXT;
  v_role TEXT := internal.current_role_code();
BEGIN
  IF v_role IS NULL OR p_object_name IS NULL OR p_object_name LIKE '%..%' OR LEFT(p_object_name, 1) = '/' THEN
    RETURN FALSE;
  END IF;

  IF p_bucket_id NOT IN ('medical-records', 'prescriptions', 'lab-reports', 'insurance-docs', 'clinical-attachments') THEN
    RETURN FALSE;
  END IF;

  v_segments := storage.foldername(p_object_name);
  IF array_length(v_segments, 1) < 2 THEN
    RETURN FALSE;
  END IF;

  BEGIN
    v_patient_uuid := v_segments[1]::UUID;
  EXCEPTION WHEN OTHERS THEN
    RETURN FALSE;
  END;

  v_category := v_segments[2];

  -- Validate bucket <-> category binding
  IF (p_bucket_id = 'prescriptions' AND v_category <> 'prescription')
     OR (p_bucket_id = 'lab-reports' AND v_category <> 'lab_result')
     OR (p_bucket_id = 'insurance-docs' AND v_category NOT IN ('insurance_card', 'passport_id', 'gop_document'))
     OR (p_bucket_id = 'medical-records' AND v_category NOT IN ('clinical_report', 'imaging'))
     OR (p_bucket_id = 'clinical-attachments' AND v_category <> 'other')
  THEN
    RETURN FALSE;
  END IF;

  IF p_operation = 'SELECT' THEN
    RETURN internal.user_can_access_attachment(v_patient_uuid, v_category);
  ELSIF p_operation IN ('INSERT', 'UPDATE') THEN
    IF v_role = 'super_admin' THEN
      RETURN TRUE;
    END IF;
    IF v_role = 'patient' THEN
      RETURN internal.current_patient_id() = v_patient_uuid
         AND v_category IN ('insurance_card', 'passport_id', 'clinical_report', 'lab_result', 'other');
    END IF;
    IF v_role = 'doctor' THEN
      RETURN internal.has_permission('attachments:write') AND internal.doctor_can_access_patient(v_patient_uuid);
    END IF;
    RETURN internal.has_permission('attachments:write')
       AND (v_role <> 'insurance_coordinator' OR v_category IN ('insurance_card', 'passport_id', 'gop_document'));
  ELSIF p_operation = 'DELETE' THEN
    RETURN v_role IN ('super_admin', 'clinic_manager') AND internal.has_permission('attachments:write');
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION internal.can_access_storage_object(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION internal.can_access_storage_object(TEXT, TEXT, TEXT) TO authenticated, service_role;

-- 3. Storage RLS Policies (`storage.buckets` and `storage.objects`)
ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS promed_storage_buckets_auth_select ON storage.buckets;
CREATE POLICY promed_storage_buckets_auth_select ON storage.buckets
  FOR SELECT TO authenticated
  USING (
    id IN ('medical-records', 'prescriptions', 'lab-reports', 'insurance-docs', 'clinical-attachments')
    AND internal.is_active_user()
  );

DROP POLICY IF EXISTS promed_storage_objects_select ON storage.objects;
CREATE POLICY promed_storage_objects_select ON storage.objects
  FOR SELECT TO authenticated
  USING (internal.can_access_storage_object(bucket_id, name, 'SELECT'));

DROP POLICY IF EXISTS promed_storage_objects_insert ON storage.objects;
CREATE POLICY promed_storage_objects_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (internal.can_access_storage_object(bucket_id, name, 'INSERT'));

DROP POLICY IF EXISTS promed_storage_objects_update ON storage.objects;
CREATE POLICY promed_storage_objects_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (internal.can_access_storage_object(bucket_id, name, 'UPDATE'))
  WITH CHECK (internal.can_access_storage_object(bucket_id, name, 'UPDATE'));

DROP POLICY IF EXISTS promed_storage_objects_delete ON storage.objects;
CREATE POLICY promed_storage_objects_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (internal.can_access_storage_object(bucket_id, name, 'DELETE'));

-- 4. Operational Realtime Publication (strictly RLS-protected operational queue & schedule status tables; never PHI clinical/attachment tables)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.appointments;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.waiting_list_entries;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;
