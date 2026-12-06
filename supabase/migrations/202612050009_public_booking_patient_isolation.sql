-- Migration 0009: Isolate public bookings into new patient records
-- A phone number is contact data, not proof that a public visitor is the owner of an existing chart.

CREATE OR REPLACE FUNCTION public.book_public_appointment_atomic(
  p_branch_id UUID,
  p_doctor_id UUID,
  p_specialty_id UUID,
  p_appointment_date DATE,
  p_start_time TIME,
  p_end_time TIME,
  p_patient_name TEXT,
  p_phone TEXT,
  p_phone_normalized TEXT,
  p_email TEXT DEFAULT NULL,
  p_preferred_language TEXT DEFAULT 'ar',
  p_reason_for_visit TEXT DEFAULT NULL,
  p_is_international BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_patient_id UUID;
  v_patient_number TEXT;
  v_booking JSONB;
BEGIN
  IF NULLIF(BTRIM(p_patient_name), '') IS NULL
     OR NULLIF(BTRIM(p_phone), '') IS NULL
     OR NULLIF(BTRIM(p_phone_normalized), '') IS NULL
     OR LENGTH(BTRIM(p_phone_normalized)) < 7
     OR p_preferred_language NOT IN ('ar', 'en') THEN
    RAISE EXCEPTION 'Valid patient name, phone, and language are required'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_patient_number := 'PRM-P-' || LPAD(NEXTVAL('public.seq_patient_number')::TEXT, 5, '0');

  INSERT INTO public.patients (
    patient_number,
    branch_id,
    full_name,
    phone,
    phone_normalized,
    email,
    preferred_language,
    is_international
  ) VALUES (
    v_patient_number,
    p_branch_id,
    BTRIM(p_patient_name),
    BTRIM(p_phone),
    BTRIM(p_phone_normalized),
    NULLIF(LOWER(BTRIM(COALESCE(p_email, ''))), ''),
    p_preferred_language,
    COALESCE(p_is_international, FALSE)
  )
  RETURNING id INTO v_patient_id;

  -- Supplying the freshly-created patient_id prevents book_appointment_atomic's
  -- legacy phone-based lookup from attaching this visitor to another chart.
  v_booking := public.book_appointment_atomic(
    p_branch_id => p_branch_id,
    p_doctor_id => p_doctor_id,
    p_specialty_id => p_specialty_id,
    p_appointment_date => p_appointment_date,
    p_start_time => p_start_time,
    p_end_time => p_end_time,
    p_source_code => 'online',
    p_status => 'confirmed',
    p_patient_id => v_patient_id,
    p_patient_name => BTRIM(p_patient_name),
    p_phone => BTRIM(p_phone),
    p_phone_normalized => BTRIM(p_phone_normalized),
    p_email => p_email,
    p_preferred_language => p_preferred_language,
    p_reason_for_visit => p_reason_for_visit,
    p_notes => CASE WHEN COALESCE(p_is_international, FALSE)
      THEN 'Booked via online international patient flow' ELSE NULL END,
    p_created_by => NULL,
    p_enforce_schedule => TRUE
  );

  RETURN v_booking;
END;
$$;

REVOKE ALL ON FUNCTION public.book_public_appointment_atomic(UUID, UUID, UUID, DATE, TIME, TIME, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_public_appointment_atomic(UUID, UUID, UUID, DATE, TIME, TIME, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN)
  TO service_role;
