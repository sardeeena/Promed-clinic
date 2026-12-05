-- Migration 0003: EMR, Clinical Encounters, Immutability Guard, Prescriptions, Laboratory, Medical Attachments & Retention

-- 1. Clinical Encounters & Immutability Protection
CREATE TABLE public.clinical_encounters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  encounter_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  chief_complaint TEXT NOT NULL DEFAULT '',
  clinical_notes TEXT NOT NULL DEFAULT '',
  examination_findings TEXT NOT NULL DEFAULT '',
  treatment_plan TEXT NOT NULL DEFAULT '',
  vitals_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'signed', 'amended')),
  signed_at TIMESTAMPTZ,
  signed_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_signed_encounter_metadata CHECK (
    status = 'draft' OR (signed_at IS NOT NULL AND signed_by IS NOT NULL)
  )
);

CREATE TRIGGER trg_clinical_encounters_updated_at
  BEFORE UPDATE ON public.clinical_encounters
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE INDEX idx_encounters_patient_date ON public.clinical_encounters(patient_id, encounter_date DESC);
CREATE INDEX idx_encounters_doctor ON public.clinical_encounters(doctor_id);

-- Enforce immutability once an encounter is signed or amended
CREATE OR REPLACE FUNCTION internal.guard_signed_encounter()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('signed', 'amended') THEN
      RAISE EXCEPTION 'Signed or amended clinical encounters cannot be deleted; use controlled amendments.'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status IN ('signed', 'amended') THEN
    IF NEW.status = 'draft' THEN
      RAISE EXCEPTION 'Signed clinical encounters cannot revert to draft.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.patient_id <> OLD.patient_id
       OR NEW.doctor_id <> OLD.doctor_id
       OR NEW.appointment_id IS DISTINCT FROM OLD.appointment_id
       OR NEW.chief_complaint IS DISTINCT FROM OLD.chief_complaint
       OR NEW.clinical_notes IS DISTINCT FROM OLD.clinical_notes
       OR NEW.examination_findings IS DISTINCT FROM OLD.examination_findings
       OR NEW.treatment_plan IS DISTINCT FROM OLD.treatment_plan
       OR NEW.vitals_json IS DISTINCT FROM OLD.vitals_json
       OR NEW.signed_at IS DISTINCT FROM OLD.signed_at
       OR NEW.signed_by IS DISTINCT FROM OLD.signed_by
    THEN
      RAISE EXCEPTION 'Finalized clinical record fields are immutable; append an entry to clinical_record_amendments.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_signed_encounter
  BEFORE UPDATE OR DELETE ON public.clinical_encounters
  FOR EACH ROW EXECUTE FUNCTION internal.guard_signed_encounter();

CREATE TABLE public.clinical_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id UUID NOT NULL REFERENCES public.clinical_encounters(id) ON DELETE CASCADE,
  author_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  note_type TEXT NOT NULL DEFAULT 'progress' CHECK (note_type IN ('progress', 'nursing', 'triage', 'follow_up')),
  note_text TEXT NOT NULL,
  is_confidential BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.clinical_record_amendments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id UUID NOT NULL REFERENCES public.clinical_encounters(id) ON DELETE RESTRICT,
  author_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL,
  amendment_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatic status bump to 'amended' when a controlled amendment is recorded
CREATE OR REPLACE FUNCTION internal.mark_encounter_amended()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.clinical_encounters
  SET status = 'amended',
      signed_at = COALESCE(signed_at, NOW()),
      signed_by = COALESCE(signed_by, NEW.author_profile_id)
  WHERE id = NEW.encounter_id
    AND status IN ('signed', 'amended');
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_mark_encounter_amended
  AFTER INSERT ON public.clinical_record_amendments
  FOR EACH ROW EXECUTE FUNCTION internal.mark_encounter_amended();

-- Block modification/deletion of historical clinical amendments
CREATE OR REPLACE FUNCTION internal.block_immutable_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Records in % are append-only and immutable.', TG_TABLE_NAME
    USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER trg_clinical_amendments_immutable
  BEFORE UPDATE OR DELETE ON public.clinical_record_amendments
  FOR EACH ROW EXECUTE FUNCTION internal.block_immutable_write();

CREATE TABLE public.diagnoses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id UUID NOT NULL REFERENCES public.clinical_encounters(id) ON DELETE CASCADE,
  icd_code TEXT,
  description TEXT NOT NULL,
  diagnosis_type TEXT NOT NULL DEFAULT 'primary' CHECK (diagnosis_type IN ('primary', 'secondary', 'differential')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Prescriptions & Line Items
CREATE TABLE public.prescriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_number TEXT NOT NULL UNIQUE,
  encounter_id UUID NOT NULL REFERENCES public.clinical_encounters(id) ON DELETE RESTRICT,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'dispensed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_prescriptions_patient ON public.prescriptions(patient_id, issued_at DESC);

CREATE TABLE public.prescription_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  medication_name TEXT NOT NULL,
  dosage TEXT NOT NULL,
  frequency TEXT NOT NULL,
  duration TEXT NOT NULL,
  instructions TEXT
);

-- 3. Laboratory Orders, Order Items & Results
CREATE TABLE public.laboratory_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  encounter_id UUID REFERENCES public.clinical_encounters(id) ON DELETE SET NULL,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  test_name TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine', 'urgent', 'stat')),
  clinical_indication TEXT,
  status TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered', 'sample_collected', 'result_entered', 'reviewed', 'cancelled')),
  ordered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lab_orders_patient ON public.laboratory_orders(patient_id, ordered_at DESC);

CREATE TABLE public.laboratory_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_order_id UUID NOT NULL REFERENCES public.laboratory_orders(id) ON DELETE CASCADE,
  test_code TEXT,
  test_name TEXT NOT NULL,
  specimen_type TEXT
);

-- 4. Medical Document Metadata & Attachments (Storage files live in private Supabase Storage buckets)
CREATE TABLE public.medical_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  encounter_id UUID REFERENCES public.clinical_encounters(id) ON DELETE SET NULL,
  lab_order_id UUID REFERENCES public.laboratory_orders(id) ON DELETE SET NULL,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  category TEXT NOT NULL CHECK (
    category IN (
      'clinical_report',
      'lab_result',
      'imaging',
      'insurance_card',
      'passport_id',
      'gop_document',
      'prescription',
      'other'
    )
  ),
  bucket_id TEXT NOT NULL CHECK (
    bucket_id IN ('medical-records', 'prescriptions', 'lab-reports', 'insurance-docs', 'clinical-attachments')
  ),
  object_path TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (
    mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
  ),
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  sha256_hash TEXT NOT NULL,
  scan_status TEXT NOT NULL DEFAULT 'validated_mime_magic' CHECK (
    scan_status IN ('validated_mime_magic', 'clean', 'quarantined')
  ),
  retention_until DATE,
  deleted_at TIMESTAMPTZ,
  deleted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_medical_attachments_patient ON public.medical_attachments(patient_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE public.document_metadata (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attachment_id UUID NOT NULL UNIQUE REFERENCES public.medical_attachments(id) ON DELETE CASCADE,
  issuing_facility TEXT,
  document_date DATE,
  language TEXT CHECK (language IN ('ar', 'en', 'other')),
  confidentiality_level TEXT NOT NULL DEFAULT 'restricted' CHECK (
    confidentiality_level IN ('standard', 'restricted', 'highly_confidential')
  ),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.laboratory_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_order_id UUID NOT NULL REFERENCES public.laboratory_orders(id) ON DELETE RESTRICT,
  result_summary TEXT NOT NULL,
  reference_range TEXT,
  abnormal_flag BOOLEAN NOT NULL DEFAULT FALSE,
  attachment_id UUID REFERENCES public.medical_attachments(id) ON DELETE SET NULL,
  entered_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  entered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by_doctor_id UUID REFERENCES public.doctors(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ
);

CREATE TABLE public.data_retention_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  retention_category TEXT NOT NULL,
  retain_until DATE NOT NULL,
  legal_basis TEXT NOT NULL,
  disposition_status TEXT NOT NULL DEFAULT 'active' CHECK (disposition_status IN ('active', 'archived', 'purged')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
