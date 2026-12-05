-- Migration 0002: Clinic Configuration, Schedules, Holidays, Patients, Consents, Appointments & Queues

-- 1. Medical Specialties & Services
CREATE TABLE public.specialties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  short_desc_en TEXT NOT NULL,
  short_desc_ar TEXT NOT NULL,
  overview_en TEXT NOT NULL,
  overview_ar TEXT NOT NULL,
  icon_key TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_specialties_updated_at
  BEFORE UPDATE ON public.specialties
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE TABLE public.services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  specialty_id UUID NOT NULL REFERENCES public.specialties(id) ON DELETE RESTRICT,
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  description_en TEXT,
  description_ar TEXT,
  default_price_piastres BIGINT NOT NULL DEFAULT 0 CHECK (default_price_piastres >= 0),
  currency TEXT NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD', 'EUR', 'GBP')),
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 240),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_services_updated_at
  BEFORE UPDATE ON public.services
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

-- 2. Doctors & M:N Specialty/Service Links
CREATE TABLE public.doctors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  specialty_id UUID NOT NULL REFERENCES public.specialties(id) ON DELETE RESTRICT,
  display_name_en TEXT NOT NULL,
  display_name_ar TEXT NOT NULL,
  title_en TEXT,
  title_ar TEXT,
  qualifications_en TEXT,
  qualifications_ar TEXT,
  bio_en TEXT,
  bio_ar TEXT,
  languages_spoken TEXT NOT NULL DEFAULT 'Arabic, English',
  license_number TEXT,
  consultation_fee_piastres BIGINT NOT NULL DEFAULT 0 CHECK (consultation_fee_piastres >= 0),
  slot_duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (slot_duration_minutes BETWEEN 10 AND 120),
  is_verified_profile BOOLEAN NOT NULL DEFAULT FALSE,
  is_publicly_listed BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_doctors_updated_at
  BEFORE UPDATE ON public.doctors
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE INDEX idx_doctors_specialty ON public.doctors(specialty_id) WHERE is_active = TRUE;

CREATE TABLE public.doctor_specialties (
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  specialty_id UUID NOT NULL REFERENCES public.specialties(id) ON DELETE RESTRICT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (doctor_id, specialty_id)
);

CREATE TABLE public.doctor_services (
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  custom_price_piastres BIGINT CHECK (custom_price_piastres >= 0),
  custom_duration_minutes INTEGER CHECK (custom_duration_minutes BETWEEN 5 AND 240),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (doctor_id, service_id)
);

-- 3. Clinic Schedules, Doctor Shifts (with Breaks), Doctor Leaves & Holidays
CREATE TABLE public.clinic_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  open_time TIME NOT NULL,
  close_time TIME NOT NULL,
  is_closed BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT chk_clinic_schedule_times CHECK (is_closed OR close_time > open_time),
  UNIQUE (branch_id, day_of_week)
);

CREATE TABLE public.doctor_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  break_start TIME,
  break_end TIME,
  slot_duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (slot_duration_minutes BETWEEN 10 AND 120),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT chk_doctor_schedule_window CHECK (end_time > start_time),
  CONSTRAINT chk_doctor_schedule_break CHECK (
    (break_start IS NULL AND break_end IS NULL)
    OR (break_start IS NOT NULL AND break_end IS NOT NULL AND break_end > break_start AND break_start >= start_time AND break_end <= end_time)
  ),
  UNIQUE (doctor_id, day_of_week, start_time)
);

CREATE TABLE public.doctor_leaves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_doctor_leave_dates CHECK (end_date >= start_date)
);

CREATE INDEX idx_doctor_leaves_lookup ON public.doctor_leaves(doctor_id, start_date, end_date);

CREATE TABLE public.holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  holiday_date DATE NOT NULL,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  is_closed BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (branch_id, holiday_date)
);

CREATE TABLE public.appointment_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  default_duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (default_duration_minutes BETWEEN 10 AND 180),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE public.booking_sources (
  code TEXT PRIMARY KEY,
  label_en TEXT NOT NULL,
  label_ar TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 4. Patients & Normalized Demographic/Clinical Sub-tables
CREATE TABLE public.patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_number TEXT NOT NULL UNIQUE,
  profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL,
  full_name_ar TEXT,
  date_of_birth DATE,
  gender TEXT NOT NULL DEFAULT 'unspecified' CHECK (gender IN ('male', 'female', 'unspecified')),
  phone TEXT NOT NULL,
  phone_normalized TEXT NOT NULL,
  email TEXT,
  national_id_or_passport TEXT,
  address TEXT,
  nationality TEXT NOT NULL DEFAULT 'Egyptian',
  preferred_language TEXT NOT NULL DEFAULT 'ar' CHECK (preferred_language IN ('ar', 'en')),
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  is_international BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  archived_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_patients_updated_at
  BEFORE UPDATE ON public.patients
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE INDEX idx_patients_phone_norm ON public.patients(phone_normalized);
CREATE INDEX idx_patients_email_lower ON public.patients(LOWER(email)) WHERE email IS NOT NULL;
CREATE INDEX idx_patients_number ON public.patients(patient_number);

CREATE TABLE public.patient_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL UNIQUE REFERENCES public.patients(id) ON DELETE CASCADE,
  portal_activated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  portal_terms_accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.patient_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  contact_type TEXT NOT NULL CHECK (contact_type IN ('mobile', 'whatsapp', 'email', 'landline')),
  contact_value TEXT NOT NULL,
  normalized_value TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_patient_contacts_patient ON public.patient_contacts(patient_id);

CREATE TABLE public.patient_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  address_type TEXT NOT NULL DEFAULT 'primary' CHECK (address_type IN ('primary', 'hotel_resort', 'home_country', 'billing')),
  street_or_hotel TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Hurghada',
  governorate_or_region TEXT,
  country TEXT NOT NULL DEFAULT 'Egypt',
  postal_code TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.patient_emergency_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  contact_name TEXT NOT NULL,
  relationship TEXT,
  phone TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.patient_allergies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  allergen TEXT NOT NULL,
  reaction TEXT,
  severity TEXT NOT NULL DEFAULT 'moderate' CHECK (severity IN ('mild', 'moderate', 'severe', 'life_threatening')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_patient_allergies_patient ON public.patient_allergies(patient_id) WHERE is_active = TRUE;

CREATE TABLE public.patient_medical_histories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL UNIQUE REFERENCES public.patients(id) ON DELETE CASCADE,
  blood_type TEXT,
  allergies TEXT NOT NULL DEFAULT '',
  chronic_conditions TEXT NOT NULL DEFAULT '',
  current_medications TEXT NOT NULL DEFAULT '',
  past_surgeries TEXT NOT NULL DEFAULT '',
  family_history TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_patient_med_hist_updated_at
  BEFORE UPDATE ON public.patient_medical_histories
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

CREATE TABLE public.patient_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  consent_type TEXT NOT NULL CHECK (
    consent_type IN ('privacy_policy', 'medical_treatment', 'insurance_coordination', 'portal_access', 'whatsapp_updates')
  ),
  consent_version TEXT NOT NULL DEFAULT 'v1',
  granted BOOLEAN NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  withdrawn_at TIMESTAMPTZ,
  captured_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ip_address TEXT
);

CREATE INDEX idx_patient_consents_patient ON public.patient_consents(patient_id, consent_type);

-- 5. Appointments, Status History, Cancellations, Reschedules & Waiting Queue
CREATE TABLE public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT NOT NULL UNIQUE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  specialty_id UUID NOT NULL REFERENCES public.specialties(id) ON DELETE RESTRICT,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  appointment_type_id UUID REFERENCES public.appointment_types(id) ON DELETE SET NULL,
  source_code TEXT NOT NULL DEFAULT 'online' REFERENCES public.booking_sources(code),
  appointment_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Africa/Cairo',
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (
    status IN (
      'requested',
      'confirmed',
      'checked_in',
      'waiting',
      'in_consultation',
      'completed',
      'cancelled',
      'no_show',
      'rescheduled'
    )
  ),
  reason_for_visit TEXT,
  notes TEXT,
  cancellation_reason TEXT,
  rescheduled_from_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  checked_in_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_appointment_time_window CHECK (end_time > start_time)
);

CREATE TRIGGER trg_appointments_updated_at
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION internal.set_updated_at();

-- Prevent simultaneous double-booking for the same doctor/date/time when slot is active
CREATE UNIQUE INDEX idx_appointments_unique_active_slot
  ON public.appointments(doctor_id, appointment_date, start_time)
  WHERE status NOT IN ('cancelled', 'no_show', 'rescheduled');

CREATE INDEX idx_appointments_date_status ON public.appointments(appointment_date, status);
CREATE INDEX idx_appointments_patient ON public.appointments(patient_id, appointment_date DESC);

CREATE TABLE public.appointment_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_appt_status_history_appt ON public.appointment_status_history(appointment_id, changed_at);

CREATE TABLE public.appointment_cancellations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL UNIQUE REFERENCES public.appointments(id) ON DELETE CASCADE,
  cancelled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  cancelled_via TEXT NOT NULL DEFAULT 'staff' CHECK (cancelled_via IN ('patient_portal', 'public_lookup', 'staff', 'system')),
  reason TEXT,
  notice_hours NUMERIC(8,2),
  cancelled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.appointment_reschedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  original_appointment_id UUID NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  new_appointment_id UUID NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  rescheduled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  old_date DATE NOT NULL,
  old_time TIME NOT NULL,
  new_date DATE NOT NULL,
  new_time TIME NOT NULL,
  reason TEXT,
  rescheduled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.waiting_list_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID UNIQUE REFERENCES public.appointments(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  queue_number INTEGER NOT NULL CHECK (queue_number > 0),
  queue_date DATE NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'urgent')),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'called', 'in_consultation', 'done', 'left')),
  called_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_waiting_list_date_status ON public.waiting_list_entries(queue_date, status);
