# Security, Privacy, RBAC, PostgreSQL Grants, RLS & Legal Review — Promed Clinics

## 1. Authentication & Session Architecture (Supabase Auth + `@supabase/ssr`)
- **Zero Custom Auth Tokens in Browser Storage**: All sessions use Supabase Auth HttpOnly, `SameSite=Lax`, `Secure` cookies managed via `middleware.ts` and `@supabase/ssr` (`lib/supabase/server.ts`). Legacy `promed_token` / `localStorage` tokens and hardcoded `PROMED_ADMIN_PASSCODE` env fallbacks have been completely eliminated.
- **Database-Backed Role Claims (`custom_access_token_hook`)**: On token issuance/refresh, `internal.custom_access_token_hook` reads `public.profiles.is_active` and `public.user_roles -> public.roles.code` and injects them into `app_metadata`. Users cannot self-modify `app_metadata`, `user_roles`, or `mfa_enforced`.
- **Two-Factor Authentication (TOTP MFA / AAL2)**:
  - Staff can enroll and verify RFC 6238 TOTP authenticators via `/api/auth/mfa` and the Portal UI.
  - `authenticateRequest()` checks Supabase `getAuthenticatorAssuranceLevel()`: whenever a user has enrolled TOTP (`nextLevel === 'aal2'`), all protected staff/patient API routes reject `aal1` sessions until verified to `aal2`.
- **Rate Limiting & Active Account Enforcement**:
  - `POST /api/auth/login`, `/api/auth/bootstrap`, `/api/auth/register-patient`, and public appointment endpoints invoke `public.consume_rate_limit` (PostgreSQL row-locked counter, `service_role` only). Public booking and appointment lookup also enforce shared per-phone limits using HMAC-SHA-256 keyed by the server-only Supabase secret, never storing raw phone numbers or unkeyed hashes in rate-limit keys. Public appointment lookup validates exact reference-code syntax, uses equality rather than wildcard matching, applies a shared per-phone limit using an HMAC-SHA-256 phone hash keyed by the server-only Supabase secret (never stores the raw phone or a plain hash in the rate-limit key), and returns only the appointment details needed to manage the booking.
  - Deactivated accounts (`profiles.is_active = FALSE`) are blocked immediately in both `authenticateRequest()` and RLS (`internal.is_active_user()`).
- **One-Time Bootstrap Lock**:
  - `public.claim_first_super_admin()` acquires a transaction-locked single row in `public.app_bootstrap_state` (`is_locked`), permanently blocking subsequent bootstrap attempts.

---

## 2. Role-Based Access Control (7 Roles / 28 Permissions)
- **`super_admin`**: Full clinic governance, settings, staff RBAC (`admin:users`), audit logs (`audit:read`), and system overrides.
- **`clinic_manager`**: Operations, doctor schedules, tariffs, reconciliations, approved discounts/refunds, CMS, and audit visibility. Does **not** author EMR clinical findings.
- **`receptionist`**: Patient registration, duplicate checking, scheduling, check-in queue, and administrative invoices. **Strictly blocked** from `emr:read`, `emr:write`, `prescriptions:write`, `lab:results_write`, and clinical/insurance file downloads.
- **`doctor`**: Scoped (`internal.doctor_can_access_patient` & `canDoctorAccessPatient`) to patients with whom the physician has an appointment, encounter, prescription, or lab order. Writes consultations, signed notes, immutable addenda, diagnoses, prescriptions, and lab orders.
- **`accountant`**: Invoices, multi-currency payments (`EGP`/`USD`/`EUR`/`GBP`), authorized refunds, expenses, and daily cash drawer reconciliation. Blocked from clinical EMR notes and clinical attachments.
- **`insurance_coordinator`**: Insurers, plans, policies, explicit eligibility verification logs, pre-authorisations/GOP, 8-state claims workflow, and International Patient Desk. Allowed `insurance_card`, `passport_id`, and `gop_document` attachments only — blocked from clinical EMR notes/reports.
- **`patient`**: Strict self-service scope (`internal.current_patient_id()` / `user.patient_id`): own appointments, online cancellations within clinic notice policy, reviewed lab notifications, invoices, policies, and own uploaded/released attachments.

---

## 3. PostgreSQL `GRANT` & Row Level Security (RLS) Matrix (`0006` & `0007`)
- **Default Deny Baseline**: `REVOKE ALL ON ALL TABLES/FUNCTIONS/SEQUENCES FROM PUBLIC, anon, authenticated;` plus `ALTER DEFAULT PRIVILEGES` revoking default grants on future objects.
- **`internal` Schema Isolation**: Helper functions (`internal.is_active_user()`, `internal.current_role_code()`, `internal.has_permission()`, `internal.doctor_can_access_patient()`, `internal.user_can_access_attachment()`, `internal.guard_profile_sensitive_columns()`) execute as `SECURITY DEFINER` with fixed `SET search_path = public, pg_temp` to avoid RLS self-recursion (`42P17`), and `REVOKE ALL ON SCHEMA internal FROM PUBLIC, anon, authenticated`.
- **`anon` Grants**: Strictly `SELECT` on public catalog tables only (`organizations`, `branches`, `specialties`, `services`, `doctors`, `doctor_schedules`, `holidays`, `clinic_schedules`, `appointment_types`, `booking_sources`, `insurance_providers` filtered to `approval_status='approved' AND publicly_listed=TRUE`, `articles`, `faqs`, `system_settings` filtered to safe public keys). Zero access to `patients`, `appointments`, `clinical_encounters`, `invoices`, `payments`, `audit_logs`, `rate_limits`, or `storage.objects`.
- **`authenticated` Grants + `FORCE ROW LEVEL SECURITY`**: Every table enables and forces RLS:
  - `patients`, `patient_allergies`, `patient_medical_histories`, `patient_consents`: patient reads own row; doctors read assigned patients only; reception/insurance/admin scoped by role permissions.
  - `clinical_encounters`, `clinical_notes`, `clinical_record_amendments`, `diagnoses`, `prescriptions`, `laboratory_orders`, `laboratory_results`: invisible to `receptionist` and `accountant`; `clinical_encounters` protected by `internal.guard_signed_encounter()` trigger once `status IN ('signed','amended')`.
  - `payments`, `refunds`, `financial_transactions`, `daily_reconciliations`, `audit_logs`: protected by `internal.block_immutable_write()` trigger against `UPDATE`/`DELETE`.
  - `profiles`: self-update policy guarded by `BEFORE UPDATE` trigger `internal.guard_profile_sensitive_columns()` preventing non-super-admins from changing `is_active`, `mfa_enforced`, or `email`.
- **`service_role` Only Functions**: `consume_rate_limit`, `claim_first_super_admin`, `register_patient_portal_account`, `book_public_appointment_atomic`, `book_appointment_atomic`, `reschedule_appointment_atomic`, `cancel_appointment_atomic`, `create_invoice_atomic`, `record_payment_atomic`, `record_refund_atomic`, `close_daily_cash_atomic`. The public booking wrapper creates a new patient chart in the same transaction as the appointment and never uses phone-number equality to attach an anonymous visitor to an existing chart.

---

## 4. Supabase Private Storage Security (`0007`)
- **5 Private Buckets (`public = false`, max 10 MiB, strict MIME allowlist)**:
  `medical-records`, `prescriptions`, `lab-reports`, `insurance-docs`, `clinical-attachments`.
- **Upload Integrity**: Upload requests enforce the 10 MiB limit before copying file bytes into a second buffer, apply a strict role/category allowlist and same-branch/assigned-patient checks, and validate optional encounter/lab/claim links against the same patient. Every file then passes `validateAttachmentUpload()` (magic-byte binary header verification matching declared MIME `PDF`/`JPEG`/`PNG`/`WEBP`, filename sanitization, UUID-confined object path `{patientId}/{category}/{attachmentId}_{filename}`, SHA-256 checksum stored in `medical_attachments.sha256_hash`). Storage object, attachment row, document metadata and optional claim link are checked; failed metadata steps trigger best-effort object cleanup and soft deletion, with cleanup failures logged.
- **Storage RLS (`storage.objects`)**: Direct Supabase Storage access enforces `internal.can_access_storage_object(bucket_id, name)` backed by `medical_attachments` metadata; application downloads pass through `/api/attachments/[id]` with RBAC + category verification, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, and immutable `audit_logs` download tracking.

---

## 5. Legal, Healthcare Confidentiality & Data Location Review (Egypt PDPL — Law No. 151 of 2020)
*Disclaimer: Technical assessment for operational planning only; formal sign-off by Egyptian healthcare legal counsel is required before handling live patient PHI.*

1. **Applicable Egyptian Framework**:
   - **Personal Data Protection Law (Law No. 151 of 2020)** classifies health/medical records and biometric/ID details as **Sensitive Personal Data**, requiring explicit documented consent (`patient_consents`), purpose limitation, Data Protection Officer (DPO) / clinic controller accountability, breach notification controls, and restricted cross-border transfers.
   - **Egyptian Medical Confidentiality & Ministry of Health / Medical Syndicate Rules**: Clinical notes and diagnoses must remain strictly isolated to treating clinicians and authorized clinical staff (enforced via `canDoctorAccessPatient` and signed-EMR immutability), separate from administrative reception and accounting roles.
2. **Hosting Region Verification & Cross-Border Transfer Risk**:
   - Supabase does **not** currently host a dedicated datacenter inside Egypt (`eg`). Nearest regional Supabase AWS options must be explicitly queried via the Supabase Management API / dashboard at provisioning time (for example, `eu-central-1` Frankfurt or `me-central-1` UAE / Bahrain when available on the selected plan/organization).
   - Because hosting medical data outside Egypt constitutes a **cross-border transfer of sensitive personal data** under Law 151/2020 Articles 14–16, clinic leadership and legal counsel must:
     1. Select the closest compliant Supabase region during Phase 6 (`eu-central-1` GDPR adequacy or `me-central-1` if available and approved).
     2. Execute a formal **Data Processing Addendum (DPA)** and Standard Contractual Clauses with Supabase (and SMTP/WhatsApp subprocessors).
     3. Ensure explicit bilingual **Consent for Electronic Processing & International Hosting** is captured in `patient_consents` before recording live patient data, and evaluate any Personal Data Protection Center licensing/permit obligations prior to go-live.
3. **Retention, Access & Incident Controls**:
   - All clinical/financial access and attachment downloads are logged in immutable `audit_logs`.
   - `data_retention_records` tracks retention schedules per record class rather than silently purging clinical/financial history.
   - Incident response: any suspected key or credential exposure triggers immediate key rotation in Supabase + Next.js secrets, session revocation (`supabase.auth.admin.signOut` / user deactivation), audit-log forensic inspection, and statutory breach reporting within Egypt PDPL timelines.
