# Promed Clinics — Supabase Architecture, Complete PostgreSQL Schema & API Reference

## 1. Environment & Technology Stack
- **Framework**: Next.js 15+ (App Router, React 19, TypeScript strict mode)
- **Styling & Animation**: Tailwind CSS v4, `motion/react`, `lucide-react`, `Cairo` + `Plus Jakarta Sans` + `IBM Plex Mono` fonts
- **Database**: **Supabase PostgreSQL 17+** (`supabase/migrations/202612050001`–`0009` + `supabase/seed.sql`), using UUID primary keys, strict foreign keys, partial unique booking constraint (`idx_appointments_unique_active_slot`), immutable audit/financial/signed-EMR triggers, atomic `PL/pgSQL` transaction RPCs, and explicit `GRANT` + Row Level Security (RLS) policies on every table.
- **Authentication & SSR Session Management**: **Supabase Auth** (`@supabase/ssr`, Next.js 15 `middleware.ts`) with HttpOnly cookies, DB-backed RBAC claims via `internal.custom_access_token_hook`, native TOTP MFA (`aal1` → `aal2` enforcement on staff/admin routes), and one-time cryptographically locked Super Admin bootstrap (`public.claim_first_super_admin`).
- **File Storage**: **Supabase Private Storage** (5 private buckets: `medical-records`, `prescriptions`, `lab-reports`, `insurance-docs`, `clinical-attachments`), magic-byte signature validation, SHA-256 checksums, `storage.objects` RLS, and short-lived server-minted signed URLs (`createSignedUrl`) / streamed RBAC-guarded downloads via `/api/attachments/[id]`.
- **Notifications & Realtime**: **Nodemailer** SMTP relay (`SMTP_HOST` / `SMTP_PORT` / `SMTP_FROM`), **Meta WhatsApp Cloud API** (`WHATSAPP_CLOUD_API_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID`), and **Supabase Realtime** filtered operationally (`appointments` and `waiting_list_entries` in Reception without broadcasting clinical notes/PHI).
- **Validation**: `zod` strict schema validation on all API inputs.

---

## 2. Authoritative PostgreSQL Schema (76 Public Tables + 8 Atomic Workflow RPCs + 3 Restricted Auth/Service RPCs)
The single authoritative schema lives in `supabase/migrations/`:

1. **`202612050001_extensions_and_core_rbac.sql`** (12 tables + token hook):
   - Extensions (`pgcrypto`, `pg_trgm`) and private `internal` schema (revoked from `anon`/`authenticated`).
   - `organizations`, `branches`
   - `roles`, `permissions`, `role_permissions` (7 roles, 28 permissions, 88 role-permission mappings)
   - `profiles`, `staff_profiles`, `user_roles`, `user_sessions`, `invitations`
   - `app_bootstrap_state` (single-row permanent Super Admin bootstrap lock)
   - `system_settings` (centrally editable Hurghada clinic details, hours, policies, `verification_status`)
   - `internal.custom_access_token_hook(event jsonb)` — injects DB-authoritative `app_metadata.role_code` and `is_active` into issued JWTs.
2. **`202612050002_clinic_scheduling_and_patients.sql`** (24 tables):
   - Catalog & Scheduling: `specialties`, `services`, `doctors`, `doctor_specialties`, `doctor_services`, `clinic_schedules`, `doctor_schedules`, `doctor_leaves`, `holidays`, `appointment_types`, `booking_sources`
   - Patient Domain: `patients` (`PRM-P-XXXXX`), `patient_profiles`, `patient_contacts`, `patient_addresses`, `patient_emergency_contacts`, `patient_allergies`, `patient_medical_histories`, `patient_consents`
   - Scheduling & Queue: `appointments` (with `idx_appointments_unique_active_slot` on `(doctor_id, appointment_date, start_time)` where `status NOT IN ('cancelled','no_show','rescheduled')`), `appointment_status_history`, `appointment_cancellations`, `appointment_reschedules`, `waiting_list_entries`
3. **`202612050003_emr_lab_and_attachments.sql`** (12 tables + immutability triggers):
   - `clinical_encounters` (`internal.guard_signed_encounter()` blocks edits/deletes after signing), `clinical_notes`, `clinical_record_amendments` (`internal.mark_encounter_amended()` transitions `signed -> amended`), `diagnoses`
   - `prescriptions`, `prescription_items`
   - `laboratory_orders`, `laboratory_order_items`, `laboratory_results`
   - `medical_attachments`, `document_metadata`, `data_retention_records`
4. **`202612050004_insurance_and_finance.sql`** (20 tables + immutability triggers):
   - Insurance & Pre-Auth: `insurance_providers` (`approval_status`, `publicly_listed`), `insurance_plans`, `patient_insurance_policies`, `eligibility_checks`, `authorizations`, `guarantees_of_payment`
   - Billing & Ledger: `financial_categories`, `invoices`, `invoice_items`, `payments`, `payment_allocations`, `refunds`, `expenses`, `financial_transactions`, `daily_reconciliations` (piastre integer accounting in `EGP`/`USD`/`EUR`/`GBP`; `internal.block_immutable_write()` guards `payments`, `refunds`, `financial_transactions`, `daily_reconciliations`)
   - Claims: `insurance_claims` (8-state workflow), `insurance_claim_items`, `claim_documents`, `claim_payments`, `claim_reconciliations`
5. **`202612050005_cms_notifications_audit_and_rpcs.sql`** (8 tables + 9 atomic/service RPCs):
   - Operations & CMS: `international_enquiries`, `notification_templates`, `notifications`, `notification_deliveries`, `articles`, `faqs`, `audit_logs` (immutable), `rate_limits`
   - Atomic `SECURITY DEFINER` RPCs (`SET search_path = public, internal, pg_temp`):
     - `public.consume_rate_limit(p_key, p_limit, p_window_seconds)` (`service_role` only)
     - `public.claim_first_super_admin(...)` (`service_role` only, serializes & locks bootstrap)
     - `public.book_appointment_atomic(...)` (`service_role` only, inserts/links patient + appointment + status history inside one transaction)
     - `public.book_public_appointment_atomic(...)` (`service_role` only, creates a new patient chart and appointment atomically; never reuses a chart by phone number)
     - `public.reschedule_appointment_atomic(...)`
     - `public.cancel_appointment_atomic(...)`
     - `public.create_invoice_atomic(...)`
     - `public.record_payment_atomic(...)`
     - `public.record_refund_atomic(...)`
     - `public.close_daily_cash_atomic(...)`
6. **`202612050006_grants_and_rls_policies.sql`** — Revokes default `PUBLIC`/`anon`/`authenticated` access, grants minimum table/column/function privileges, enables `FORCE ROW LEVEL SECURITY` on every table, and installs recursion-free `internal.*` helpers + role/ownership policies.
7. **`202612050007_storage_buckets_and_rls.sql`** — Creates 5 private Storage buckets (10 MiB limit, PDF/JPEG/PNG/WEBP only) and installs strict `storage.objects` RLS policies.
8. **`202612050008_atomic_patient_portal_registration.sql`** — Creates profile, patient record, patient-profile link, baseline medical-history row, explicit portal-access consent and patient role in one transaction. Execution is restricted to `service_role`; it never attaches a new account to an existing patient solely by phone number.
9. **`202612050009_public_booking_patient_isolation.sql`** — Creates a new patient chart in the same transaction as each anonymous public appointment booking, and passes that explicit patient ID into the existing atomic appointment workflow. Public visitors cannot attach appointments to existing charts based only on phone number.

---

## 3. API Route Inventory (`/app/api/*`)

### Public & Booking Endpoints (Rate-Limited, `no-store`)
- `GET /api/public/clinic` — Published branches, verified settings metadata, active specialties, services, clinicians, published articles/FAQs, and approved public insurers.
- `GET /api/public/availability?doctorId=...&date=YYYY-MM-DD` — Real-time doctor schedule slots minus holidays, leaves, and active bookings.
- `POST /api/public/appointments` — Online appointment booking via `book_public_appointment_atomic` RPC; creates a new isolated patient chart and a unique appointment reference (`PRM-YYYY-XXXXX`).
- `GET/POST /api/public/appointments/lookup` — Reference-code + phone verification lookup and notice-window online cancellation.
- `POST /api/public/international-enquiry` — International Patient Desk enquiry intake.

### Authentication & Session Endpoints (`@supabase/ssr` HttpOnly Cookies)
- `GET /api/auth/status` — Returns `{ configured, authenticated, requiresMfa, aal, bootstrapAvailable, user }`.
- `POST /api/auth/bootstrap` — One-time initial `super_admin` creation (locked permanently after first use).
- `POST /api/auth/login` — Rate-limited email/password login via Supabase Auth; enforces active profile and MFA challenge state.
- `POST /api/auth/register-patient` — Creates patient Auth identity and transactionally creates its linked patient records after explicit portal terms acceptance; does not auto-link a legacy patient record by phone number.
- `POST/GET /api/auth/mfa` — Lists, enrolls, verifies (`aal1 -> aal2`), or removes TOTP MFA factors.
- `GET /api/auth/callback` — Exchanges Supabase PKCE `code` / password recovery links safely.
- `POST /api/auth/logout` — Signs out Supabase session and clears SSR auth cookies.

### Patient Self-Service & Private Attachments
- `GET/POST /api/patient-portal` — Authenticated `patient` read/update for own appointments, online cancellations, reviewed lab alerts, invoices, policies, and preferences.
- `POST /api/attachments` — Magic-byte + MIME + 10 MiB validated upload to private Supabase Storage + SHA-256 record + audit log.
- `GET/DELETE /api/attachments/[id]` — RBAC + category-checked private Storage stream/signed download or authorized soft delete.

### Staff Portal Endpoints (RBAC + AAL2 MFA Enforced)
- `GET /api/portal/dashboard` — Role-filtered operational KPIs and queues.
- `GET/POST/PATCH /api/portal/appointments` — Reception/clinical schedule management, check-in queue, waiting list, reschedule, and cancellation.
- `GET/POST /api/portal/patients` & `GET/PATCH /api/portal/patients/[id]` — Patient registration, duplicate detection, demographics, allergies, histories, consents.
- `GET/POST/PATCH /api/portal/emr` — Doctor-scoped clinical encounters, immutable amendments, diagnoses, prescriptions, and lab orders/results.
- `GET/POST/PATCH /api/portal/doctors` — Clinician directory, verification flag, weekly shifts, leaves, and branch holidays.
- `GET/POST /api/portal/finance` — Transactional invoices, partial/full payments, authorized refunds, expenses, financial categories, and daily cash drawer closings.
- `GET/POST/PATCH /api/portal/insurance` — Insurance providers, plans, patient policies, explicit eligibility checks, pre-auth/GOP, 8-state claims pipeline, and international enquiries.
- `GET/POST /api/portal/notifications` — Bilingual templates, SMTP/WhatsApp live dispatch, delivery logs, and provider config status.
- `GET/POST/PATCH /api/portal/admin` — `system_settings`, specialties/services/articles/FAQs CMS, staff RBAC/active-state/MFA-enforcement management, immutable audit logs, and sanitized diagnostic JSON export.

---

## 4. Extracted Brand Identity
- **Primary Purple**: `#441A8D` (Top Bar & Active Nav), `#650B96` (CTA Buttons)
- **Logo Medical Blue**: `#206EB6`
- **Light Lavender Surfaces**: `#F4F1FA`, `#DCD1EE`
- **Dark Navy Headings**: `#0F172A`
- **Gold Accent (limited)**: `#D97706`
- **Logo Asset**: Exact supplied Promed Clinics emblem + wordmark (`/assets/aistudio/FB_IMG_1796487168309_4efac743.jpg` & tight crop `/assets/images/promed_logo_tight.png`)

## 5. Missing Clinic Information Requiring Client Confirmation
Stored centrally in `system_settings` and flagged `[Pending Confirmation]` in `/portal` until verified by Promed Clinics leadership:
1. Primary & secondary telephone numbers (`010 25326395`, `010 05802003`) & routing.
2. Official email (`info@promedclinics.com`) & WhatsApp Business API phone number ID.
3. Exact street number/landmarks on El-Nasr Street, Hurghada, and Google Maps coordinates.
4. Official working hours per day and branch holiday schedule.
5. Verified roster of clinicians (full names, Egyptian Medical Syndicate IDs, degrees, shifts, fees).
6. Verified direct-billing insurance provider contracts and TPA agreements.
7. Consultation, procedure, and laboratory tariff schedule in EGP.
8. Legal/Privacy Officer review under Egypt Personal Data Protection Law (Law No. 151 of 2020).
