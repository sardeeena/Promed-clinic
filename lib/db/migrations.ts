import type { DatabaseSync } from 'node:sqlite';

export interface Migration {
  version: number;
  name: string;
  upSql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_core_org_auth_clinic_emr_finance_insurance',
    upSql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- 1. Organizations & Branches
      CREATE TABLE IF NOT EXISTS organizations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        name_en TEXT NOT NULL,
        name_ar TEXT NOT NULL,
        legal_name TEXT,
        tax_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS branches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
        code TEXT NOT NULL UNIQUE,
        name_en TEXT NOT NULL,
        name_ar TEXT NOT NULL,
        address_en TEXT NOT NULL,
        address_ar TEXT NOT NULL,
        city TEXT NOT NULL DEFAULT 'Hurghada',
        governorate TEXT NOT NULL DEFAULT 'Red Sea',
        country TEXT NOT NULL DEFAULT 'Egypt',
        timezone TEXT NOT NULL DEFAULT 'Africa/Cairo',
        phone_primary TEXT,
        phone_secondary TEXT,
        email TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- 2. Roles, Permissions & Users
      CREATE TABLE IF NOT EXISTS roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        name_en TEXT NOT NULL,
        name_ar TEXT NOT NULL,
        description TEXT
      );

      CREATE TABLE IF NOT EXISTS permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        module TEXT NOT NULL,
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS role_permissions (
        role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
        PRIMARY KEY (role_id, permission_id)
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
        role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
        email TEXT NOT NULL UNIQUE,
        phone TEXT,
        full_name_en TEXT NOT NULL,
        full_name_ar TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        mfa_enabled INTEGER NOT NULL DEFAULT 0,
        mfa_secret TEXT,
        preferred_language TEXT NOT NULL DEFAULT 'ar' CHECK (preferred_language IN ('ar', 'en')),
        is_active INTEGER NOT NULL DEFAULT 1,
        last_login_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- 3. System Settings (centrally editable clinic configuration)
      CREATE TABLE IF NOT EXISTS clinic_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        label_en TEXT NOT NULL,
        label_ar TEXT NOT NULL,
        verification_status TEXT NOT NULL DEFAULT 'pending_confirmation' CHECK (verification_status IN ('pending_confirmation', 'confirmed')),
        is_public INTEGER NOT NULL DEFAULT 1,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- 4. Specialties, Services & Doctors
      CREATE TABLE IF NOT EXISTS specialties (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        name_en TEXT NOT NULL,
        name_ar TEXT NOT NULL,
        short_desc_en TEXT NOT NULL,
        short_desc_ar TEXT NOT NULL,
        overview_en TEXT NOT NULL,
        overview_ar TEXT NOT NULL,
        icon_key TEXT NOT NULL,
        display_order INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS services (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        specialty_id INTEGER NOT NULL REFERENCES specialties(id) ON DELETE CASCADE,
        code TEXT NOT NULL UNIQUE,
        name_en TEXT NOT NULL,
        name_ar TEXT NOT NULL,
        description_en TEXT,
        description_ar TEXT,
        service_type TEXT NOT NULL DEFAULT 'consultation' CHECK (service_type IN ('consultation', 'procedure', 'lab_test', 'package')),
        default_price_piastres INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'EGP',
        duration_minutes INTEGER NOT NULL DEFAULT 30,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS doctors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
        branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
        specialty_id INTEGER NOT NULL REFERENCES specialties(id) ON DELETE RESTRICT,
        slug TEXT NOT NULL UNIQUE,
        display_name_en TEXT NOT NULL,
        display_name_ar TEXT NOT NULL,
        title_en TEXT,
        title_ar TEXT,
        qualifications_en TEXT,
        qualifications_ar TEXT,
        languages_spoken TEXT NOT NULL DEFAULT 'Arabic, English',
        license_number TEXT,
        consultation_fee_piastres INTEGER NOT NULL DEFAULT 0,
        slot_duration_minutes INTEGER NOT NULL DEFAULT 30,
        is_verified_profile INTEGER NOT NULL DEFAULT 0,
        is_publicly_listed INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        bio_en TEXT,
        bio_ar TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS doctor_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
        day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        slot_duration_minutes INTEGER NOT NULL DEFAULT 30,
        is_active INTEGER NOT NULL DEFAULT 1,
        UNIQUE(doctor_id, day_of_week, start_time)
      );

      CREATE TABLE IF NOT EXISTS doctor_leaves (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        reason TEXT,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- 5. Patients, Medical History & Consents
      CREATE TABLE IF NOT EXISTS patients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_number TEXT NOT NULL UNIQUE,
        user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
        branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
        full_name TEXT NOT NULL,
        full_name_ar TEXT,
        date_of_birth TEXT,
        gender TEXT CHECK (gender IN ('male', 'female', 'unspecified')),
        phone TEXT NOT NULL,
        phone_normalized TEXT NOT NULL,
        email TEXT,
        national_id_or_passport TEXT,
        address TEXT,
        nationality TEXT DEFAULT 'Egyptian',
        preferred_language TEXT NOT NULL DEFAULT 'ar' CHECK (preferred_language IN ('ar', 'en')),
        emergency_contact_name TEXT,
        emergency_contact_phone TEXT,
        is_international INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS patient_medical_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL UNIQUE REFERENCES patients(id) ON DELETE CASCADE,
        blood_type TEXT,
        allergies TEXT DEFAULT '',
        chronic_conditions TEXT DEFAULT '',
        current_medications TEXT DEFAULT '',
        past_surgeries TEXT DEFAULT '',
        family_history TEXT DEFAULT '',
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS consent_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
        consent_type TEXT NOT NULL CHECK (consent_type IN ('privacy_policy', 'treatment', 'telehealth', 'insurance_sharing')),
        granted INTEGER NOT NULL DEFAULT 1,
        language TEXT NOT NULL DEFAULT 'ar',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- 6. Appointments & Waiting List
      CREATE TABLE IF NOT EXISTS appointments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        reference_code TEXT NOT NULL UNIQUE,
        branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
        patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
        specialty_id INTEGER NOT NULL REFERENCES specialties(id) ON DELETE RESTRICT,
        service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
        appointment_date TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        timezone TEXT NOT NULL DEFAULT 'Africa/Cairo',
        status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'confirmed', 'checked_in', 'waiting', 'in_consultation', 'completed', 'cancelled', 'no_show', 'rescheduled')),
        source TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'reception', 'international_desk', 'phone')),
        reason_for_visit TEXT,
        cancellation_reason TEXT,
        checked_in_at TEXT,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_unique_active_slot
        ON appointments(doctor_id, appointment_date, start_time)
        WHERE status NOT IN ('cancelled', 'no_show', 'rescheduled');

      CREATE TABLE IF NOT EXISTS waiting_list_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        appointment_id INTEGER NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
        queue_number INTEGER NOT NULL,
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'urgent', 'priority')),
        status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'called', 'in_room', 'done', 'left')),
        arrived_at TEXT NOT NULL DEFAULT (datetime('now')),
        called_at TEXT
      );

      -- 7. Electronic Medical Records (Encounters, Addenda, Diagnoses, Rx, Lab)
      CREATE TABLE IF NOT EXISTS encounters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
        patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
        encounter_date TEXT NOT NULL,
        chief_complaint TEXT NOT NULL,
        clinical_notes TEXT DEFAULT '',
        examination_findings TEXT DEFAULT '',
        vital_signs_json TEXT DEFAULT '{}',
        treatment_plan TEXT DEFAULT '',
        follow_up_instructions TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'signed', 'amended')),
        signed_at TEXT,
        signed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS encounter_addenda (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        encounter_id INTEGER NOT NULL REFERENCES encounters(id) ON DELETE RESTRICT,
        author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        reason TEXT NOT NULL,
        addendum_text TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS diagnoses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        encounter_id INTEGER NOT NULL REFERENCES encounters(id) ON DELETE CASCADE,
        icd_code TEXT,
        description TEXT NOT NULL,
        diagnosis_type TEXT NOT NULL DEFAULT 'primary' CHECK (diagnosis_type IN ('primary', 'secondary', 'differential')),
        approved_by_doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS prescriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        prescription_number TEXT NOT NULL UNIQUE,
        encounter_id INTEGER NOT NULL REFERENCES encounters(id) ON DELETE RESTRICT,
        patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
        status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('draft', 'issued', 'cancelled')),
        notes TEXT,
        issued_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS prescription_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        prescription_id INTEGER NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
        medication_name TEXT NOT NULL,
        dosage TEXT NOT NULL,
        frequency TEXT NOT NULL,
        duration TEXT NOT NULL,
        instructions TEXT
      );

      CREATE TABLE IF NOT EXISTS lab_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT NOT NULL UNIQUE,
        encounter_id INTEGER REFERENCES encounters(id) ON DELETE SET NULL,
        patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
        test_name TEXT NOT NULL,
        test_code TEXT,
        priority TEXT NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine', 'urgent', 'stat')),
        clinical_indication TEXT,
        status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'sample_collected', 'processing', 'result_ready', 'reviewed', 'cancelled')),
        ordered_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS medical_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        encounter_id INTEGER REFERENCES encounters(id) ON DELETE SET NULL,
        lab_order_id INTEGER REFERENCES lab_orders(id) ON DELETE SET NULL,
        category TEXT NOT NULL CHECK (category IN ('clinical_report', 'lab_result', 'imaging', 'insurance_card', 'passport_id', 'gop_document', 'other')),
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL UNIQUE,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        checksum_sha256 TEXT NOT NULL,
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS lab_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lab_order_id INTEGER NOT NULL REFERENCES lab_orders(id) ON DELETE CASCADE,
        result_summary TEXT NOT NULL,
        reference_range TEXT,
        abnormal_flag INTEGER NOT NULL DEFAULT 0,
        attachment_id INTEGER REFERENCES medical_attachments(id) ON DELETE SET NULL,
        entered_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reviewed_by_doctor_id INTEGER REFERENCES doctors(id) ON DELETE SET NULL,
        reviewed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- 8. International Insurance & Claims Management
      CREATE TABLE IF NOT EXISTS insurance_providers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        tpa_administrator TEXT,
        contact_person TEXT,
        phone TEXT,
        email TEXT,
        billing_mode TEXT NOT NULL DEFAULT 'reimbursement' CHECK (billing_mode IN ('direct_billing', 'reimbursement', 'both')),
        approval_status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (approval_status IN ('pending_approval', 'approved', 'suspended', 'expired')),
        publicly_listed INTEGER NOT NULL DEFAULT 0,
        contract_reference TEXT,
        effective_date TEXT,
        expiry_date TEXT,
        agreed_tariffs_notes TEXT,
        required_documents TEXT,
        submission_rules TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS insurance_plans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider_id INTEGER NOT NULL REFERENCES insurance_providers(id) ON DELETE CASCADE,
        plan_name TEXT NOT NULL,
        coverage_scope TEXT,
        default_patient_share_pct INTEGER NOT NULL DEFAULT 0,
        annual_limit_amount INTEGER,
        currency TEXT NOT NULL DEFAULT 'EUR',
        requires_preauth INTEGER NOT NULL DEFAULT 1,
        UNIQUE(provider_id, plan_name)
      );

      CREATE TABLE IF NOT EXISTS patient_policies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
        provider_id INTEGER NOT NULL REFERENCES insurance_providers(id) ON DELETE RESTRICT,
        plan_id INTEGER REFERENCES insurance_plans(id) ON DELETE SET NULL,
        policy_number TEXT NOT NULL,
        card_number TEXT,
        policyholder_name TEXT NOT NULL,
        dependants_notes TEXT,
        coverage_start TEXT,
        coverage_end TEXT,
        patient_share_pct INTEGER NOT NULL DEFAULT 0,
        deductible_piastres INTEGER NOT NULL DEFAULT 0,
        coverage_limit_piastres INTEGER,
        currency TEXT NOT NULL DEFAULT 'EGP',
        exclusions TEXT,
        card_attachment_id INTEGER REFERENCES medical_attachments(id) ON DELETE SET NULL,
        coverage_verified INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS eligibility_checks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_policy_id INTEGER NOT NULL REFERENCES patient_policies(id) ON DELETE CASCADE,
        appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
        verification_date TEXT NOT NULL,
        verification_method TEXT NOT NULL CHECK (verification_method IN ('portal', 'phone', 'email', 'tpa_api', 'written_confirmation')),
        verified_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        reference_number TEXT NOT NULL,
        is_eligible INTEGER NOT NULL DEFAULT 0,
        approved_services TEXT,
        coverage_notes TEXT,
        attachment_id INTEGER REFERENCES medical_attachments(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS authorisations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_policy_id INTEGER NOT NULL REFERENCES patient_policies(id) ON DELETE CASCADE,
        encounter_id INTEGER REFERENCES encounters(id) ON DELETE SET NULL,
        requested_services TEXT NOT NULL,
        estimated_amount_piastres INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'EGP',
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'partially_approved', 'rejected', 'expired')),
        auth_reference TEXT,
        approved_limit_piastres INTEGER,
        valid_until TEXT,
        notes TEXT,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS gop_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authorisation_id INTEGER NOT NULL REFERENCES authorisations(id) ON DELETE CASCADE,
        gop_reference TEXT NOT NULL UNIQUE,
        issued_by_insurer TEXT NOT NULL,
        guaranteed_amount_piastres INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'EGP',
        issue_date TEXT NOT NULL,
        expiry_date TEXT,
        attachment_id INTEGER REFERENCES medical_attachments(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- 9. Billing & Financial Management (integer minor units / piastres)
      CREATE TABLE IF NOT EXISTS financial_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        name_en TEXT NOT NULL,
        name_ar TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('income', 'expense'))
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_number TEXT NOT NULL UNIQUE,
        branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
        patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
        encounter_id INTEGER REFERENCES encounters(id) ON DELETE SET NULL,
        patient_policy_id INTEGER REFERENCES patient_policies(id) ON DELETE SET NULL,
        currency TEXT NOT NULL DEFAULT 'EGP',
        exchange_rate_to_egp REAL NOT NULL DEFAULT 1.0,
        subtotal_piastres INTEGER NOT NULL DEFAULT 0,
        discount_piastres INTEGER NOT NULL DEFAULT 0,
        discount_authorized_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        discount_reason TEXT,
        tax_piastres INTEGER NOT NULL DEFAULT 0,
        total_piastres INTEGER NOT NULL DEFAULT 0,
        insurer_portion_piastres INTEGER NOT NULL DEFAULT 0,
        patient_portion_piastres INTEGER NOT NULL DEFAULT 0,
        paid_piastres INTEGER NOT NULL DEFAULT 0,
        refunded_piastres INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('draft', 'issued', 'partially_paid', 'paid', 'refunded', 'void')),
        issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        issued_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS invoice_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
        category_id INTEGER REFERENCES financial_categories(id) ON DELETE SET NULL,
        item_type TEXT NOT NULL CHECK (item_type IN ('consultation', 'service', 'laboratory', 'medication', 'other')),
        description TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
        unit_price_piastres INTEGER NOT NULL DEFAULT 0,
        line_total_piastres INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        receipt_number TEXT NOT NULL UNIQUE,
        invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
        payer_type TEXT NOT NULL DEFAULT 'patient' CHECK (payer_type IN ('patient', 'insurer', 'tpa')),
        payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'card', 'bank_transfer', 'insurer_settlement')),
        amount_piastres INTEGER NOT NULL CHECK (amount_piastres > 0),
        currency TEXT NOT NULL DEFAULT 'EGP',
        reference_note TEXT,
        received_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        paid_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS refunds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        refund_number TEXT NOT NULL UNIQUE,
        invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
        payment_id INTEGER REFERENCES payments(id) ON DELETE SET NULL,
        amount_piastres INTEGER NOT NULL CHECK (amount_piastres > 0),
        refund_method TEXT NOT NULL CHECK (refund_method IN ('cash', 'card_reversal', 'bank_transfer')),
        reason TEXT NOT NULL,
        authorized_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        refunded_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
        category_id INTEGER NOT NULL REFERENCES financial_categories(id) ON DELETE RESTRICT,
        vendor_name TEXT NOT NULL,
        description TEXT NOT NULL,
        amount_piastres INTEGER NOT NULL CHECK (amount_piastres > 0),
        currency TEXT NOT NULL DEFAULT 'EGP',
        payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'bank_transfer', 'card')),
        expense_date TEXT NOT NULL,
        recorded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS daily_cash_closings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
        closing_date TEXT NOT NULL UNIQUE,
        cash_collected_piastres INTEGER NOT NULL DEFAULT 0,
        card_collected_piastres INTEGER NOT NULL DEFAULT 0,
        cash_refunded_piastres INTEGER NOT NULL DEFAULT 0,
        cash_expenses_piastres INTEGER NOT NULL DEFAULT 0,
        expected_cash_drawer_piastres INTEGER NOT NULL DEFAULT 0,
        actual_counted_cash_piastres INTEGER NOT NULL DEFAULT 0,
        variance_piastres INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        closed_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        closed_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS claims (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        claim_number TEXT NOT NULL UNIQUE,
        invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
        patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        provider_id INTEGER NOT NULL REFERENCES insurance_providers(id) ON DELETE RESTRICT,
        patient_policy_id INTEGER NOT NULL REFERENCES patient_policies(id) ON DELETE RESTRICT,
        authorisation_id INTEGER REFERENCES authorisations(id) ON DELETE SET NULL,
        gop_id INTEGER REFERENCES gop_records(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
          'draft', 'awaiting_verification', 'awaiting_authorisation', 'ready_for_submission',
          'submitted', 'pending', 'partially_approved', 'approved', 'rejected', 'paid', 'closed'
        )),
        claimed_amount_piastres INTEGER NOT NULL DEFAULT 0,
        approved_amount_piastres INTEGER NOT NULL DEFAULT 0,
        paid_amount_piastres INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'EGP',
        submitted_at TEXT,
        insurer_response_notes TEXT,
        rejection_reason TEXT,
        resubmission_count INTEGER NOT NULL DEFAULT 0,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS claim_line_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
        invoice_item_id INTEGER NOT NULL REFERENCES invoice_items(id) ON DELETE RESTRICT,
        claimed_piastres INTEGER NOT NULL,
        approved_piastres INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'included' CHECK (status IN ('included', 'approved', 'rejected'))
      );
    `,
  },
  {
    version: 2,
    name: '002_international_desk_notifications_cms_audit',
    upSql: `
      CREATE TABLE IF NOT EXISTS international_enquiries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        reference_code TEXT NOT NULL UNIQUE,
        patient_name TEXT NOT NULL,
        nationality TEXT NOT NULL,
        phone_whatsapp TEXT NOT NULL,
        email TEXT NOT NULL,
        preferred_language TEXT NOT NULL DEFAULT 'en',
        specialty_interest TEXT,
        has_travel_insurance INTEGER NOT NULL DEFAULT 0,
        insurer_name TEXT,
        policy_number TEXT,
        requested_dates TEXT,
        message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'collecting_docs', 'eligibility_pending', 'appointment_scheduled', 'closed')),
        assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
        coordinator_notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS notification_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')),
        subject_en TEXT,
        subject_ar TEXT,
        body_en TEXT NOT NULL,
        body_ar TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
        appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
        claim_id INTEGER REFERENCES claims(id) ON DELETE SET NULL,
        template_code TEXT,
        channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')),
        recipient TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'ar',
        subject TEXT,
        message_body TEXT NOT NULL,
        delivery_status TEXT NOT NULL DEFAULT 'queued' CHECK (delivery_status IN ('queued', 'sent', 'failed', 'not_configured')),
        provider_message_id TEXT,
        error_detail TEXT,
        sent_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        sent_at TEXT
      );

      CREATE TABLE IF NOT EXISTS articles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        specialty_id INTEGER REFERENCES specialties(id) ON DELETE SET NULL,
        title_en TEXT NOT NULL,
        title_ar TEXT NOT NULL,
        summary_en TEXT NOT NULL,
        summary_ar TEXT NOT NULL,
        content_en TEXT NOT NULL,
        content_ar TEXT NOT NULL,
        is_published INTEGER NOT NULL DEFAULT 1,
        published_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS faqs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL DEFAULT 'general',
        question_en TEXT NOT NULL,
        question_ar TEXT NOT NULL,
        answer_en TEXT NOT NULL,
        answer_ar TEXT NOT NULL,
        display_order INTEGER NOT NULL DEFAULT 0,
        is_published INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        user_email TEXT,
        user_role TEXT,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        summary TEXT NOT NULL,
        metadata_json TEXT DEFAULT '{}',
        ip_address TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 3,
    name: '003_operational_indexes',
    upSql: `
      CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone_normalized);
      CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(full_name);
      CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(appointment_date);
      CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);
      CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
      CREATE INDEX IF NOT EXISTS idx_encounters_patient ON encounters(patient_id);
      CREATE INDEX IF NOT EXISTS idx_invoices_patient ON invoices(patient_id);
      CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
      CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
    `,
  },
];

export function runMigrations(db: DatabaseSync): number[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const existing = new Set<number>(
    (db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map(
      (r) => r.version
    )
  );

  const newlyApplied: number[] = [];
  for (const m of MIGRATIONS) {
    if (existing.has(m.version)) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(m.upSql);
      db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(m.version, m.name);
      db.exec('COMMIT');
      newlyApplied.push(m.version);
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  return newlyApplied;
}
