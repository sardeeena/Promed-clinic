-- Migration 0005: International Enquiries, Notifications & Deliveries, CMS (Articles/FAQs), Immutable Audit Trail, Rate Limits & Atomic Transactional RPCs

-- 1. International Patient Desk Enquiries
CREATE TABLE public.international_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT NOT NULL UNIQUE,
  patient_name TEXT NOT NULL,
  nationality TEXT NOT NULL,
  phone_whatsapp TEXT NOT NULL,
  email TEXT NOT NULL,
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('ar', 'en')),
  specialty_interest TEXT,
  has_travel_insurance BOOLEAN NOT NULL DEFAULT FALSE,
  insurer_name TEXT,
  policy_number TEXT,
  requested_dates TEXT,
  message TEXT NOT NULL,
  urgency TEXT NOT NULL DEFAULT 'normal' CHECK (urgency IN ('normal', 'urgent')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (
    status IN (
      'new',
      'contacted',
      'collecting_docs',
      'eligibility_pending',
      'appointment_scheduled',
      'closed'
    )
  ),
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  coordinator_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_international_enquiries_updated_at
  BEFORE UPDATE ON public.international_enquiries
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE INDEX idx_intl_enquiries_status ON public.international_enquiries(status, created_at DESC);

-- 2. Notification Templates, Dispatches & Delivery Attempts
CREATE TABLE public.notification_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')),
  subject_en TEXT,
  subject_ar TEXT,
  body_en TEXT NOT NULL,
  body_ar TEXT NOT NULL,
  whatsapp_template_name TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.patients(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')),
  recipient TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'ar' CHECK (language IN ('ar', 'en')),
  subject TEXT,
  message_body TEXT NOT NULL,
  template_code TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'queued' CHECK (
    delivery_status IN ('queued', 'sent', 'failed', 'not_configured')
  ),
  provider_message TEXT,
  sent_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_created ON public.notifications(created_at DESC);

CREATE TABLE public.notification_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  message_type TEXT NOT NULL DEFAULT 'transactional',
  recipient TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('smtp', 'whatsapp_cloud_api', 'sms_gateway', 'none')),
  provider_message_id TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
  delivery_status TEXT NOT NULL CHECK (delivery_status IN ('queued', 'sent', 'failed', 'not_configured')),
  failure_reason TEXT,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ
);

CREATE INDEX idx_notification_deliveries_notif ON public.notification_deliveries(notification_id, attempted_at DESC);

-- 3. CMS Articles & Bilingual FAQs
CREATE TABLE public.articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  specialty_id UUID REFERENCES public.specialties(id) ON DELETE SET NULL,
  title_en TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  summary_en TEXT NOT NULL,
  summary_ar TEXT NOT NULL,
  content_en TEXT NOT NULL,
  content_ar TEXT NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  published_at TIMESTAMPTZ,
  author_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_articles_updated_at
  BEFORE UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE TABLE public.faqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL DEFAULT 'general',
  question_en TEXT NOT NULL,
  question_ar TEXT NOT NULL,
  answer_en TEXT NOT NULL,
  answer_ar TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT TRUE
);

-- 4. Append-Only Immutable Audit Logs & Persistent Rate Limit Buckets
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION internal.block_immutable_write();

CREATE TABLE public.rate_limits (
  bucket_key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL DEFAULT 1,
  window_reset_at TIMESTAMPTZ NOT NULL
);

-- 5. Transactional Server RPCs (Exposed in `public` ONLY for `service_role` via REVOKE FROM PUBLIC, anon, authenticated)

-- 5a. Atomic Rate Limit Check
CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_key TEXT,
  p_limit INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_hits INTEGER;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  INSERT INTO public.rate_limits (bucket_key, hits, window_reset_at)
  VALUES (p_key, 1, v_now + make_interval(secs => p_window_seconds))
  ON CONFLICT (bucket_key) DO UPDATE
  SET hits = CASE
        WHEN public.rate_limits.window_reset_at <= v_now THEN 1
        ELSE public.rate_limits.hits + 1
      END,
      window_reset_at = CASE
        WHEN public.rate_limits.window_reset_at <= v_now THEN v_now + make_interval(secs => p_window_seconds)
        ELSE public.rate_limits.window_reset_at
      END
  RETURNING hits INTO v_hits;

  RETURN v_hits <= p_limit;
END;
$$;

-- 5b. One-Time Controlled Super Admin Claim
CREATE OR REPLACE FUNCTION public.claim_first_super_admin(
  p_profile_id UUID,
  p_branch_id UUID,
  p_email TEXT,
  p_full_name_en TEXT,
  p_full_name_ar TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_claimed BOOLEAN;
  v_role_id UUID;
BEGIN
  SELECT super_admin_claimed INTO v_claimed
  FROM public.app_bootstrap_state
  WHERE id = 1
  FOR UPDATE;

  IF v_claimed IS TRUE THEN
    RAISE EXCEPTION 'Super Administrator bootstrap has already been completed and permanently locked.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT id INTO v_role_id FROM public.roles WHERE code = 'super_admin';
  IF v_role_id IS NULL THEN
    RAISE EXCEPTION 'super_admin role is missing from roles table';
  END IF;

  INSERT INTO public.profiles (
    id, branch_id, email, full_name_en, full_name_ar, is_active, mfa_enforced
  )
  VALUES (
    p_profile_id, p_branch_id, LOWER(TRIM(p_email)), TRIM(p_full_name_en), TRIM(p_full_name_ar), TRUE, TRUE
  );

  INSERT INTO public.staff_profiles (profile_id, branch_id, job_title_en, job_title_ar, department, is_active)
  VALUES (p_profile_id, p_branch_id, 'Clinic Super Administrator', 'مدير النظام الأعلى', 'Administration', TRUE);

  INSERT INTO public.user_roles (profile_id, role_id, branch_id, is_primary, assigned_by)
  VALUES (p_profile_id, v_role_id, p_branch_id, TRUE, p_profile_id);

  UPDATE public.app_bootstrap_state
  SET super_admin_claimed = TRUE,
      claimed_by_profile_id = p_profile_id,
      claimed_at = NOW(),
      locked_reason = 'Initial Super Administrator claimed and locked'
  WHERE id = 1;

  INSERT INTO public.audit_logs (
    actor_profile_id, actor_email, actor_role, action, entity_type, entity_id, summary
  ) VALUES (
    p_profile_id, LOWER(TRIM(p_email)), 'super_admin', 'SUPER_ADMIN_BOOTSTRAP_CLAIMED', 'profile', p_profile_id::TEXT,
    'Initial Super Administrator claimed; one-time bootstrap locked permanently.'
  );

  RETURN p_profile_id;
END;
$$;

-- 5c. Atomic Appointment Booking (Checks holidays, doctor leave, schedule+break, duplicate slot lock, status history & queue)
CREATE OR REPLACE FUNCTION public.book_appointment_atomic(
  p_branch_id UUID,
  p_doctor_id UUID,
  p_specialty_id UUID,
  p_appointment_date DATE,
  p_start_time TIME,
  p_end_time TIME,
  p_source_code TEXT DEFAULT 'online',
  p_status TEXT DEFAULT 'confirmed',
  p_patient_id UUID DEFAULT NULL,
  p_patient_name TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_phone_normalized TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_preferred_language TEXT DEFAULT 'ar',
  p_reason_for_visit TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_created_by UUID DEFAULT NULL,
  p_enforce_schedule BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_doc_active BOOLEAN;
  v_holiday_closed BOOLEAN;
  v_on_leave BOOLEAN;
  v_has_shift BOOLEAN;
  v_patient_id UUID := p_patient_id;
  v_patient_num TEXT;
  v_appt_id UUID;
  v_ref_code TEXT;
  v_queue_num INTEGER := NULL;
  v_dow SMALLINT := EXTRACT(DOW FROM p_appointment_date)::SMALLINT;
BEGIN
  IF p_end_time <= p_start_time THEN
    RAISE EXCEPTION 'Appointment end_time must be after start_time' USING ERRCODE = 'check_violation';
  END IF;

  SELECT is_active INTO v_doc_active
  FROM public.doctors
  WHERE id = p_doctor_id AND branch_id = p_branch_id;

  IF v_doc_active IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Selected doctor/clinic is inactive or invalid for this branch' USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.holidays
    WHERE branch_id = p_branch_id AND holiday_date = p_appointment_date AND is_closed = TRUE
  ) INTO v_holiday_closed;

  IF v_holiday_closed THEN
    RAISE EXCEPTION 'Clinic is closed on selected holiday date' USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.doctor_leaves
    WHERE doctor_id = p_doctor_id AND p_appointment_date BETWEEN start_date AND end_date
  ) INTO v_on_leave;

  IF v_on_leave THEN
    RAISE EXCEPTION 'Doctor is on scheduled leave on selected date' USING ERRCODE = 'check_violation';
  END IF;

  IF p_enforce_schedule THEN
    SELECT EXISTS (
      SELECT 1 FROM public.doctor_schedules ds
      WHERE ds.doctor_id = p_doctor_id
        AND ds.day_of_week = v_dow
        AND ds.is_active = TRUE
        AND p_start_time >= ds.start_time
        AND p_end_time <= ds.end_time
        AND (
          ds.break_start IS NULL
          OR p_end_time <= ds.break_start
          OR p_start_time >= ds.break_end
        )
    ) INTO v_has_shift;

    IF NOT v_has_shift THEN
      RAISE EXCEPTION 'Selected time is outside active clinic shift or overlaps scheduled break'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF v_patient_id IS NULL THEN
    IF p_phone_normalized IS NULL OR p_patient_name IS NULL THEN
      RAISE EXCEPTION 'Patient details required when patient_id is omitted' USING ERRCODE = 'check_violation';
    END IF;

    SELECT id INTO v_patient_id
    FROM public.patients
    WHERE phone_normalized = p_phone_normalized
      AND archived_at IS NULL
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_patient_id IS NULL THEN
      v_patient_num := 'PRM-P-' || LPAD(nextval('public.seq_patient_number')::TEXT, 5, '0');
      INSERT INTO public.patients (
        patient_number, branch_id, full_name, phone, phone_normalized, email, preferred_language, created_by
      ) VALUES (
        v_patient_num, p_branch_id, TRIM(p_patient_name), TRIM(p_phone), p_phone_normalized,
        NULLIF(LOWER(TRIM(COALESCE(p_email, ''))), ''), COALESCE(p_preferred_language, 'ar'), p_created_by
      )
      RETURNING id INTO v_patient_id;
    END IF;
  END IF;

  v_ref_code := 'PRM-' || EXTRACT(YEAR FROM p_appointment_date)::INTEGER || '-' ||
    LPAD(nextval('public.seq_appointment_ref')::TEXT, 5, '0');

  INSERT INTO public.appointments (
    reference_code, branch_id, patient_id, doctor_id, specialty_id, source_code,
    appointment_date, start_time, end_time, status, reason_for_visit, notes,
    checked_in_at, created_by
  ) VALUES (
    v_ref_code, p_branch_id, v_patient_id, p_doctor_id, p_specialty_id, p_source_code,
    p_appointment_date, p_start_time, p_end_time, p_status, p_reason_for_visit, p_notes,
    CASE WHEN p_status IN ('checked_in', 'waiting') THEN NOW() ELSE NULL END,
    p_created_by
  )
  RETURNING id INTO v_appt_id;

  INSERT INTO public.appointment_status_history (
    appointment_id, previous_status, new_status, changed_by, reason
  ) VALUES (
    v_appt_id, NULL, p_status, p_created_by, 'Initial booking (' || p_source_code || ')'
  );

  IF p_status IN ('checked_in', 'waiting') THEN
    SELECT COALESCE(MAX(queue_number), 0) + 1 INTO v_queue_num
    FROM public.waiting_list_entries
    WHERE queue_date = p_appointment_date;

    INSERT INTO public.waiting_list_entries (
      appointment_id, patient_id, doctor_id, queue_number, queue_date, priority, status
    ) VALUES (
      v_appt_id, v_patient_id, p_doctor_id, v_queue_num, p_appointment_date, 'normal', 'waiting'
    );
  END IF;

  RETURN jsonb_build_object(
    'appointmentId', v_appt_id,
    'referenceCode', v_ref_code,
    'patientId', v_patient_id,
    'status', p_status,
    'queueNumber', v_queue_num
  );
END;
$$;

-- 5d. Atomic Appointment Reschedule
CREATE OR REPLACE FUNCTION public.reschedule_appointment_atomic(
  p_appointment_id UUID,
  p_new_date DATE,
  p_new_start_time TIME,
  p_new_end_time TIME,
  p_actor_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT 'Rescheduled by request'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old public.appointments%ROWTYPE;
  v_new_id UUID;
  v_new_ref TEXT;
  v_dow SMALLINT := EXTRACT(DOW FROM p_new_date)::SMALLINT;
  v_has_shift BOOLEAN;
  v_holiday_closed BOOLEAN;
  v_on_leave BOOLEAN;
BEGIN
  IF p_new_end_time <= p_new_start_time THEN
    RAISE EXCEPTION 'Appointment end_time must be after start_time' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_old
  FROM public.appointments
  WHERE id = p_appointment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Appointment not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_old.status IN ('cancelled', 'completed', 'no_show', 'rescheduled') THEN
    RAISE EXCEPTION 'Appointment in status % cannot be rescheduled', v_old.status USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.holidays
    WHERE branch_id = v_old.branch_id AND holiday_date = p_new_date AND is_closed = TRUE
  ) INTO v_holiday_closed;
  IF v_holiday_closed THEN
    RAISE EXCEPTION 'Clinic is closed on selected holiday date' USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.doctor_leaves
    WHERE doctor_id = v_old.doctor_id AND p_new_date BETWEEN start_date AND end_date
  ) INTO v_on_leave;
  IF v_on_leave THEN
    RAISE EXCEPTION 'Doctor is on scheduled leave on selected date' USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.doctor_schedules ds
    WHERE ds.doctor_id = v_old.doctor_id
      AND ds.day_of_week = v_dow
      AND ds.is_active = TRUE
      AND p_new_start_time >= ds.start_time
      AND p_new_end_time <= ds.end_time
      AND (
        ds.break_start IS NULL
        OR p_new_end_time <= ds.break_start
        OR p_new_start_time >= ds.break_end
      )
  ) INTO v_has_shift;
  IF NOT v_has_shift THEN
    RAISE EXCEPTION 'Selected time is outside active clinic shift or overlaps scheduled break'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.appointments
  SET status = 'rescheduled',
      notes = COALESCE(notes || ' | ', '') || 'Rescheduled to ' || p_new_date::TEXT || ' ' || p_new_start_time::TEXT
  WHERE id = v_old.id;

  UPDATE public.waiting_list_entries
  SET status = 'left'
  WHERE appointment_id = v_old.id AND status IN ('waiting', 'called');

  v_new_ref := 'PRM-' || EXTRACT(YEAR FROM p_new_date)::INTEGER || '-' ||
    LPAD(nextval('public.seq_appointment_ref')::TEXT, 5, '0');

  INSERT INTO public.appointments (
    reference_code, branch_id, patient_id, doctor_id, specialty_id, service_id,
    appointment_type_id, source_code, appointment_date, start_time, end_time,
    status, reason_for_visit, notes, rescheduled_from_id, created_by
  ) VALUES (
    v_new_ref, v_old.branch_id, v_old.patient_id, v_old.doctor_id, v_old.specialty_id, v_old.service_id,
    v_old.appointment_type_id, v_old.source_code, p_new_date, p_new_start_time, p_new_end_time,
    'confirmed', v_old.reason_for_visit, v_old.notes, v_old.id, COALESCE(p_actor_id, v_old.created_by)
  )
  RETURNING id INTO v_new_id;

  INSERT INTO public.appointment_reschedules (
    original_appointment_id, new_appointment_id, rescheduled_by, old_date, old_time, new_date, new_time, reason
  ) VALUES (
    v_old.id, v_new_id, p_actor_id, v_old.appointment_date, v_old.start_time, p_new_date, p_new_start_time, p_reason
  );

  INSERT INTO public.appointment_status_history (appointment_id, previous_status, new_status, changed_by, reason)
  VALUES
    (v_old.id, v_old.status, 'rescheduled', p_actor_id, p_reason),
    (v_new_id, NULL, 'confirmed', p_actor_id, 'Rescheduled from ' || v_old.reference_code);

  RETURN jsonb_build_object(
    'previousAppointmentId', v_old.id,
    'newAppointmentId', v_new_id,
    'referenceCode', v_new_ref,
    'appointmentDate', p_new_date::TEXT,
    'startTime', to_char(p_new_start_time, 'HH24:MI'),
    'status', 'confirmed'
  );
END;
$$;

-- 5e. Atomic Appointment Cancellation
CREATE OR REPLACE FUNCTION public.cancel_appointment_atomic(
  p_appointment_id UUID,
  p_actor_id UUID DEFAULT NULL,
  p_cancelled_by_type TEXT DEFAULT 'staff',
  p_reason TEXT DEFAULT 'Cancelled by request'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_appt public.appointments%ROWTYPE;
BEGIN
  SELECT * INTO v_appt
  FROM public.appointments
  WHERE id = p_appointment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Appointment not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_appt.status IN ('cancelled', 'completed', 'rescheduled') THEN
    RAISE EXCEPTION 'Appointment in status % cannot be cancelled', v_appt.status USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.appointments
  SET status = 'cancelled',
      cancellation_reason = COALESCE(NULLIF(TRIM(p_reason), ''), 'Cancelled')
  WHERE id = v_appt.id;

  UPDATE public.waiting_list_entries
  SET status = 'left'
  WHERE appointment_id = v_appt.id AND status IN ('waiting', 'called');

  INSERT INTO public.appointment_cancellations (
    appointment_id, cancelled_by, cancelled_via, reason
  ) VALUES (
    v_appt.id,
    p_actor_id,
    CASE
      WHEN p_cancelled_by_type IN ('patient_portal', 'public_lookup', 'staff', 'system') THEN p_cancelled_by_type
      ELSE 'staff'
    END,
    COALESCE(NULLIF(TRIM(p_reason), ''), 'Cancelled')
  );

  INSERT INTO public.appointment_status_history (
    appointment_id, previous_status, new_status, changed_by, reason
  ) VALUES (
    v_appt.id, v_appt.status, 'cancelled', p_actor_id, COALESCE(NULLIF(TRIM(p_reason), ''), 'Cancelled')
  );

  RETURN jsonb_build_object(
    'appointmentId', v_appt.id,
    'referenceCode', v_appt.reference_code,
    'status', 'cancelled'
  );
END;
$$;

-- 5f. Atomic Invoice Creation (Integer piastres only, computes server-side line totals)
CREATE OR REPLACE FUNCTION public.create_invoice_atomic(
  p_branch_id UUID,
  p_patient_id UUID,
  p_appointment_id UUID DEFAULT NULL,
  p_currency TEXT DEFAULT 'EGP',
  p_discount_piastres BIGINT DEFAULT 0,
  p_tax_piastres BIGINT DEFAULT 0,
  p_insurance_portion_piastres BIGINT DEFAULT 0,
  p_items JSONB DEFAULT '[]'::jsonb,
  p_issued_by UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item JSONB;
  v_subtotal BIGINT := 0;
  v_qty INTEGER;
  v_unit BIGINT;
  v_line BIGINT;
  v_total BIGINT;
  v_patient_portion BIGINT;
  v_inv_num TEXT;
  v_inv_id UUID;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Invoice requires at least one item' USING ERRCODE = 'check_violation';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item->>'quantity')::INTEGER, 1);
    v_unit := COALESCE((v_item->>'unitPricePiastres')::BIGINT, 0);
    IF v_qty <= 0 OR v_unit < 0 THEN
      RAISE EXCEPTION 'Invalid invoice item quantity or unit price' USING ERRCODE = 'check_violation';
    END IF;
    v_subtotal := v_subtotal + (v_qty * v_unit);
  END LOOP;

  v_total := GREATEST(0, v_subtotal - COALESCE(p_discount_piastres, 0) + COALESCE(p_tax_piastres, 0));
  IF COALESCE(p_insurance_portion_piastres, 0) > v_total THEN
    RAISE EXCEPTION 'Insurance portion exceeds invoice total' USING ERRCODE = 'check_violation';
  END IF;
  v_patient_portion := GREATEST(0, v_total - COALESCE(p_insurance_portion_piastres, 0));

  v_inv_num := 'INV-' || EXTRACT(YEAR FROM NOW())::INTEGER || '-' ||
    LPAD(nextval('public.seq_invoice_number')::TEXT, 5, '0');

  INSERT INTO public.invoices (
    invoice_number, branch_id, patient_id, appointment_id, currency,
    subtotal_piastres, discount_piastres, tax_piastres, total_piastres,
    insurer_portion_piastres, patient_portion_piastres, status, issued_by
  ) VALUES (
    v_inv_num, p_branch_id, p_patient_id, p_appointment_id, COALESCE(p_currency, 'EGP'),
    v_subtotal, COALESCE(p_discount_piastres, 0), COALESCE(p_tax_piastres, 0), v_total,
    COALESCE(p_insurance_portion_piastres, 0), v_patient_portion, 'issued', p_issued_by
  )
  RETURNING id INTO v_inv_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item->>'quantity')::INTEGER, 1);
    v_unit := COALESCE((v_item->>'unitPricePiastres')::BIGINT, 0);
    v_line := v_qty * v_unit;
    INSERT INTO public.invoice_items (
      invoice_id, service_id, item_type, description, quantity, unit_price_piastres, line_total_piastres
    ) VALUES (
      v_inv_id,
      NULLIF(v_item->>'serviceId', '')::UUID,
      CASE
        WHEN (v_item->>'itemType') IN ('consultation', 'service', 'laboratory', 'medication', 'other') THEN v_item->>'itemType'
        ELSE 'service'
      END,
      COALESCE(NULLIF(TRIM(COALESCE(v_item->>'description', v_item->>'descriptionEn', v_item->>'descriptionAr')), ''), 'Medical Service'),
      v_qty,
      v_unit,
      v_line
    );
  END LOOP;

  RETURN jsonb_build_object(
    'invoiceId', v_inv_id,
    'invoiceNumber', v_inv_num,
    'totalPiastres', v_total,
    'patientPortionPiastres', v_patient_portion,
    'insurancePortionPiastres', COALESCE(p_insurance_portion_piastres, 0)
  );
END;
$$;

-- 5g. Atomic Payment Recording (Locks Invoice FOR UPDATE, prevents overpayment, updates status & financial ledger)
CREATE OR REPLACE FUNCTION public.record_payment_atomic(
  p_invoice_id UUID,
  p_payer_type TEXT,
  p_payment_method TEXT,
  p_amount_piastres BIGINT,
  p_reference_note TEXT,
  p_received_by UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
  v_receipt TEXT;
  v_pay_id UUID;
  v_new_paid BIGINT;
  v_net_paid BIGINT;
  v_new_status TEXT;
BEGIN
  IF p_amount_piastres <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be positive' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_inv.status = 'void' THEN
    RAISE EXCEPTION 'Cannot record payment against void invoice' USING ERRCODE = 'check_violation';
  END IF;

  v_new_paid := v_inv.paid_piastres + p_amount_piastres;
  v_net_paid := v_new_paid - v_inv.refunded_piastres;
  IF v_net_paid > v_inv.total_piastres THEN
    RAISE EXCEPTION 'Payment exceeds outstanding invoice balance' USING ERRCODE = 'check_violation';
  END IF;

  v_receipt := 'RCP-' || EXTRACT(YEAR FROM NOW())::INTEGER || '-' ||
    LPAD(nextval('public.seq_receipt_number')::TEXT, 5, '0');

  INSERT INTO public.payments (
    receipt_number, invoice_id, payer_type, payment_method, amount_piastres, currency, reference_note, received_by
  ) VALUES (
    v_receipt, v_inv.id, p_payer_type, p_payment_method, p_amount_piastres, v_inv.currency, p_reference_note, p_received_by
  )
  RETURNING id INTO v_pay_id;

  IF v_net_paid >= v_inv.total_piastres AND v_inv.total_piastres > 0 THEN
    v_new_status := 'paid';
  ELSIF v_net_paid > 0 THEN
    v_new_status := 'partially_paid';
  ELSE
    v_new_status := 'issued';
  END IF;

  UPDATE public.invoices
  SET paid_piastres = v_new_paid,
      status = v_new_status
  WHERE id = v_inv.id;

  INSERT INTO public.financial_transactions (
    branch_id, tx_type, direction, payment_method, amount_piastres, currency, invoice_id, payment_id, recorded_by
  ) VALUES (
    v_inv.branch_id, 'payment', 'inflow', p_payment_method, p_amount_piastres, v_inv.currency, v_inv.id, v_pay_id, p_received_by
  );

  RETURN jsonb_build_object(
    'paymentId', v_pay_id,
    'receiptNumber', v_receipt,
    'invoiceStatus', v_new_status,
    'paidPiastres', v_new_paid
  );
END;
$$;

-- 5h. Atomic Refund Recording (Locks Invoice FOR UPDATE, prevents over-refund)
CREATE OR REPLACE FUNCTION public.record_refund_atomic(
  p_invoice_id UUID,
  p_amount_piastres BIGINT,
  p_refund_method TEXT,
  p_reason TEXT,
  p_approved_by UUID,
  p_processed_by UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
  v_refund_num TEXT;
  v_refund_id UUID;
  v_new_refunded BIGINT;
  v_net_paid BIGINT;
  v_new_status TEXT;
BEGIN
  IF p_amount_piastres <= 0 THEN
    RAISE EXCEPTION 'Refund amount must be positive' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF (v_inv.paid_piastres - v_inv.refunded_piastres) < p_amount_piastres THEN
    RAISE EXCEPTION 'Refund exceeds net collected amount' USING ERRCODE = 'check_violation';
  END IF;

  v_new_refunded := v_inv.refunded_piastres + p_amount_piastres;
  v_net_paid := v_inv.paid_piastres - v_new_refunded;

  v_refund_num := 'RFD-' || EXTRACT(YEAR FROM NOW())::INTEGER || '-' ||
    LPAD(nextval('public.seq_refund_number')::TEXT, 5, '0');

  INSERT INTO public.refunds (
    refund_number, invoice_id, amount_piastres, refund_method, reason, approved_by, processed_by
  ) VALUES (
    v_refund_num, v_inv.id, p_amount_piastres, p_refund_method, p_reason, p_approved_by, p_processed_by
  )
  RETURNING id INTO v_refund_id;

  IF v_new_refunded > 0 AND v_net_paid <= 0 THEN
    v_new_status := 'refunded';
  ELSIF v_net_paid >= v_inv.total_piastres AND v_inv.total_piastres > 0 THEN
    v_new_status := 'paid';
  ELSIF v_net_paid > 0 THEN
    v_new_status := 'partially_paid';
  ELSE
    v_new_status := 'issued';
  END IF;

  UPDATE public.invoices
  SET refunded_piastres = v_new_refunded,
      status = v_new_status
  WHERE id = v_inv.id;

  INSERT INTO public.financial_transactions (
    branch_id, tx_type, direction, payment_method, amount_piastres, currency, invoice_id, refund_id, recorded_by
  ) VALUES (
    v_inv.branch_id, 'refund', 'outflow', p_refund_method, p_amount_piastres, v_inv.currency, v_inv.id, v_refund_id, p_processed_by
  );

  RETURN jsonb_build_object(
    'refundId', v_refund_id,
    'refundNumber', v_refund_num,
    'invoiceStatus', v_new_status
  );
END;
$$;

-- 5i. Atomic Daily Cash Reconciliation Close
CREATE OR REPLACE FUNCTION public.close_daily_cash_atomic(
  p_branch_id UUID,
  p_reconciliation_date DATE,
  p_counted_cash_piastres BIGINT,
  p_notes TEXT,
  p_closed_by UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cash_in BIGINT := 0;
  v_card_in BIGINT := 0;
  v_transfer_in BIGINT := 0;
  v_refunds_cash BIGINT := 0;
  v_expenses_cash BIGINT := 0;
  v_expected_cash BIGINT := 0;
  v_variance BIGINT := 0;
  v_id UUID;
BEGIN
  SELECT COALESCE(SUM(amount_piastres), 0) INTO v_cash_in
  FROM public.financial_transactions
  WHERE branch_id = p_branch_id AND tx_type = 'payment' AND payment_method = 'cash'
    AND (occurred_at AT TIME ZONE 'Africa/Cairo')::DATE = p_reconciliation_date;

  SELECT COALESCE(SUM(amount_piastres), 0) INTO v_card_in
  FROM public.financial_transactions
  WHERE branch_id = p_branch_id AND tx_type = 'payment' AND payment_method = 'card'
    AND (occurred_at AT TIME ZONE 'Africa/Cairo')::DATE = p_reconciliation_date;

  SELECT COALESCE(SUM(amount_piastres), 0) INTO v_transfer_in
  FROM public.financial_transactions
  WHERE branch_id = p_branch_id AND tx_type = 'payment' AND payment_method = 'bank_transfer'
    AND (occurred_at AT TIME ZONE 'Africa/Cairo')::DATE = p_reconciliation_date;

  SELECT COALESCE(SUM(amount_piastres), 0) INTO v_refunds_cash
  FROM public.financial_transactions
  WHERE branch_id = p_branch_id AND tx_type = 'refund' AND payment_method = 'cash'
    AND (occurred_at AT TIME ZONE 'Africa/Cairo')::DATE = p_reconciliation_date;

  SELECT COALESCE(SUM(amount_piastres), 0) INTO v_expenses_cash
  FROM public.expenses
  WHERE branch_id = p_branch_id AND expense_date = p_reconciliation_date AND payment_method = 'cash';

  v_expected_cash := v_cash_in - v_refunds_cash - v_expenses_cash;
  v_variance := COALESCE(p_counted_cash_piastres, 0) - v_expected_cash;

  INSERT INTO public.daily_reconciliations (
    branch_id, closing_date,
    cash_collected_piastres, card_collected_piastres, bank_transfer_collected_piastres,
    cash_refunded_piastres, cash_expenses_piastres,
    expected_cash_drawer_piastres, actual_counted_cash_piastres, variance_piastres,
    notes, closed_by, closed_at
  ) VALUES (
    p_branch_id, p_reconciliation_date,
    v_cash_in, v_card_in, v_transfer_in,
    v_refunds_cash, v_expenses_cash,
    v_expected_cash, COALESCE(p_counted_cash_piastres, 0), v_variance,
    p_notes, p_closed_by, NOW()
  )
  ON CONFLICT (branch_id, closing_date) DO UPDATE
  SET cash_collected_piastres = EXCLUDED.cash_collected_piastres,
      card_collected_piastres = EXCLUDED.card_collected_piastres,
      bank_transfer_collected_piastres = EXCLUDED.bank_transfer_collected_piastres,
      cash_refunded_piastres = EXCLUDED.cash_refunded_piastres,
      cash_expenses_piastres = EXCLUDED.cash_expenses_piastres,
      expected_cash_drawer_piastres = EXCLUDED.expected_cash_drawer_piastres,
      actual_counted_cash_piastres = EXCLUDED.actual_counted_cash_piastres,
      variance_piastres = EXCLUDED.variance_piastres,
      notes = EXCLUDED.notes,
      closed_by = EXCLUDED.closed_by,
      closed_at = NOW()
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'reconciliationId', v_id,
    'expectedCashPiastres', v_expected_cash,
    'countedCashPiastres', COALESCE(p_counted_cash_piastres, 0),
    'variancePiastres', v_variance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_first_super_admin(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.book_appointment_atomic(UUID, UUID, UUID, DATE, TIME, TIME, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reschedule_appointment_atomic(UUID, DATE, TIME, TIME, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_appointment_atomic(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_invoice_atomic(UUID, UUID, UUID, TEXT, BIGINT, BIGINT, BIGINT, JSONB, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_payment_atomic(UUID, TEXT, TEXT, BIGINT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_refund_atomic(UUID, BIGINT, TEXT, TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.close_daily_cash_atomic(UUID, DATE, BIGINT, TEXT, UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.consume_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_first_super_admin(UUID, UUID, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.book_appointment_atomic(UUID, UUID, UUID, DATE, TIME, TIME, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION public.reschedule_appointment_atomic(UUID, DATE, TIME, TIME, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_appointment_atomic(UUID, UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_invoice_atomic(UUID, UUID, UUID, TEXT, BIGINT, BIGINT, BIGINT, JSONB, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_payment_atomic(UUID, TEXT, TEXT, BIGINT, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_refund_atomic(UUID, BIGINT, TEXT, TEXT, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.close_daily_cash_atomic(UUID, DATE, BIGINT, TEXT, UUID) TO service_role;
