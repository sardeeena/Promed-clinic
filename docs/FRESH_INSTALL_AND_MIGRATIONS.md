# Fresh Installation, Environment Variables & Data Migration Guide

## 1. Environment Variable Reference (`.env.example`)
Copy `.env.example` to `.env.local` for local/self-hosted deployment or configure via hosting/CI Secrets. Never prefix `SUPABASE_SECRET_KEY`, `SMTP_PASS`, `WHATSAPP_CLOUD_API_TOKEN`, or `GEMINI_API_KEY` with `NEXT_PUBLIC_`.

| Variable | Visibility | Required | Purpose |
|---|---|---|---|
| `APP_URL` / `NEXT_PUBLIC_APP_URL` | Server / Public | Yes | Canonical base URL (`http://localhost:3000` locally; `https://...` in staging/prod) for OAuth/password-reset redirects |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Yes (live DB) | Dedicated Promed Clinics Supabase project URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Yes (live DB) | Supabase 2026 Publishable key (`sb_publishable_...`) used by browser + `@supabase/ssr` |
| `SUPABASE_SECRET_KEY` | **Server-Only** | Yes (live DB) | Supabase 2026 Secret key (`sb_secret_...`) for server routes, atomic RPCs, and private Storage signing |
| `SMTP_HOST` | Server-Only | Optional | SMTP relay host for Nodemailer transactional emails |
| `SMTP_PORT` | Server-Only | Optional | SMTP port (`587` STARTTLS or `465` SMTPS) |
| `SMTP_SECURE` | Server-Only | Optional | `'true'` for SMTPS port 465, `'false'` for port 587 |
| `SMTP_USER` / `SMTP_PASS` | Server-Only | Optional | SMTP relay credentials |
| `SMTP_FROM` | Server-Only | Optional | Sender header (`Promed Clinics <no-reply@promedclinics.com>`) |
| `WHATSAPP_CLOUD_API_TOKEN` | Server-Only | Optional | Meta Graph API bearer token for approved WhatsApp notifications |
| `WHATSAPP_PHONE_NUMBER_ID` | Server-Only | Optional | Meta WhatsApp Business phone number ID |
| `GEMINI_API_KEY` | Server-Only | Optional | Runtime AI Studio environment variable (unused unless AI features are enabled) |

---

## 2. Fresh Installation Steps (Local & Staging/Production)
1. **Install Dependencies & Verify Local Postgres Suite**:
   ```bash
   bun install --frozen-lockfile
   bun run typecheck
   bun run lint
   bun run test
   bun run build
   ```
   (`bun run test` boots isolated in-memory `@electric-sql/pglite` instances, applies `supabase/migrations/202612050001`–`0009` + `supabase/seed.sql`, and tests all RPCs, RLS policies, and Storage rules without touching any remote server. The test-only bootstrap provisions Storage bucket fixtures from the declarations below; it does not imply that migrations write to Supabase-managed Storage tables.)
2. **Apply Schema to a Dedicated Supabase Project (only after explicit approval and a verified backup)**:
   ```bash
   supabase --version
   supabase --help
   supabase link --project-ref <PROMED_PROJECT_REF>
   supabase migration list --linked
   supabase db push --linked
   # Provision the five private buckets declared in supabase/config.toml.
   supabase seed buckets --linked
   supabase migration list --linked
   # Seed baseline non-PHI clinic configuration (branches, roles, permissions, 6 specialties, default duty slots, FAQs, articles):
   # Apply the reviewed non-PHI seed only to the verified Promed project.
   # Use the installed Supabase CLI's documented SQL execution method or a
   # protected direct PostgreSQL connection; never put a DB URL in .env.example.
   ```
3. **Configure Supabase Auth Settings**:
   - Enable Email + Password provider and TOTP MFA in Supabase Auth (`supabase/config.toml` reflects recommended defaults).
   - Register `internal.custom_access_token_hook` under **Authentication → Hooks → Customize Access Token (JWT) Claims**.
   - Add `<APP_URL>/api/auth/callback` to **Authentication → URL Configuration → Redirect URLs**.
4. **Claim First Super Admin Access (`/portal/login`)**:
   - On a clean database (`app_bootstrap_state.is_locked = false`), `/portal/login` displays the one-time **Initial Super Admin Bootstrap** form.
   - Submitting creates the `auth.users` identity, calls `public.claim_first_super_admin(...)`, and permanently locks bootstrap (`is_locked = true`).
   - Use `/portal` → **Admin, CMS & Audit** to create individual staff accounts, confirm pending clinic settings, enroll TOTP MFA, and verify clinician profiles.

---

**Storage provisioning and ownership:** The five private buckets (`medical-records`, `prescriptions`, `lab-reports`, `insurance-docs`, `clinical-attachments`) are declared in `supabase/config.toml` with a 10 MiB limit and PDF/JPEG/PNG/WEBP allowlist. Supabase CLI applies bucket configuration separately from SQL migrations. The migration must not `INSERT`/`UPDATE` `storage.buckets`, create policies on `storage.buckets`, or run `ALTER TABLE` against `storage.buckets` or `storage.objects`; Supabase owns and manages the Storage schema and RLS activation. Application-specific authorization is enforced by policies on `storage.objects` only. The local PGlite bootstrap seeds matching bucket fixtures and enables object RLS to emulate the platform-managed baseline.

---

## 3. Migration History (`supabase/migrations/`)
| Migration File | Scope |
|---|---|
| `202612050001_extensions_and_core_rbac.sql` | Extensions, `internal` schema, branches, roles/permissions, profiles, bootstrap lock, `system_settings`, JWT token hook |
| `202612050002_clinic_scheduling_and_patients.sql` | Specialties, services, doctors, schedules/leaves/holidays, normalized patients, appointments + active unique slot index, waiting list |
| `202612050003_emr_lab_and_attachments.sql` | Signed-immutable EMR encounters, amendments, diagnoses, prescriptions, lab orders/results, medical attachments, retention records |
| `202612050004_insurance_and_finance.sql` | Insurers, plans, policies, eligibility checks, authorizations/GOP, piastre invoices/payments/refunds/expenses/closings, claims |
| `202612050005_cms_notifications_audit_and_rpcs.sql` | International enquiries, notifications & deliveries, articles, FAQs, immutable `audit_logs`, `rate_limits`, 9 atomic/service RPCs |
| `202612050006_grants_and_rls_policies.sql` | Zero-default REVOKE baseline, minimal `GRANT` matrix, `FORCE ROW LEVEL SECURITY` on all 76 public tables, role/ownership policies |
| `202612050007_storage_buckets_and_rls.sql` | Strict role/ownership-aware RLS policies on Supabase-managed `storage.objects`; no DDL or DML against managed Storage tables |
| `202612050008_atomic_patient_portal_registration.sql` | Transactional patient portal profile/patient/role/consent creation; prevents unverified phone-only linking to existing clinic records |
| `202612050009_public_booking_patient_isolation.sql` | Creates a new patient record atomically for each public booking; prevents phone-only reuse of existing patient charts |

---

## 4. Legacy SQLite Inspection & Data Migration Policy

The initial Git commit contains historical SQLite artifacts: `data/promed.db`, `data/promed.db-shm` and `data/promed.db-wal`. CI has now read the original database together with its WAL/SHM sidecars and counted 47 tables. It found zero rows in the patient, user, appointment, encounter, diagnosis, prescription, laboratory, invoice, payment, claim, medical-attachment and audit-log table categories. Populated configuration/catalog rows included 6 doctors and 36 doctor schedules; these entries are unverified and must not be published as approved clinic master data.

The current working tree ignores the `data/` directory and SQLite database/WAL/SHM files. This does not remove the historical Git objects. Before production approval:

1. Manually verify the six doctor catalog rows and 36 schedules with clinic leadership.
2. If any populated configuration values contain personal data or credentials, assess exposure and rotate affected secrets.
3. Decide with collaborators whether to purge the historical database blobs as defense-in-depth; coordinate and verify any history rewrite.
4. Keep test data and future genuine clinic records separate.

If a genuine legacy export is later approved for migration, use a separate controlled import procedure. Never import the historical repository database by default.

---

## 5. CI package manager and reproducible verification

The repository contains `bun.lock`, not `package-lock.json`. GitHub Actions therefore installs Bun and runs `bun install --frozen-lockfile`. Do not configure npm dependency caching or run `npm ci` unless an npm lockfile is intentionally added and maintained.

CI runs locked dependency installation, static security checks, TypeScript, ESLint, the domain/PGlite PostgreSQL migration and RLS tests, the Next.js production build, then a local production-server Playwright smoke test. The post-merge run for `cf9fdf056e0692aea4b16f92a68f69e6b515749d` completed successfully on 2026-12-05: [GitHub Actions run 47583303832](https://github.com/sardeeena/Promed-clinic/actions/runs/47583303832).

The Playwright smoke suite checks route responses and uncaught page errors for the homepage, appointments, doctors, insurance, patient portal and staff login. It is not a substitute for authenticated role-isolation tests, complete clinical workflow acceptance or live integration tests.

## 6. Environment variable safety

`.env.example` contains placeholders only. Configure real values in ignored `.env.local` or the hosting/GitHub environment secret manager.

- `APP_URL` and `NEXT_PUBLIC_APP_URL` must match the exact deployed origin.
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` belong to the dedicated Promed project.
- `SUPABASE_SECRET_KEY` is server-only and must never be prefixed with `NEXT_PUBLIC_`.
- SMTP values remain blank until a sender domain and relay are verified. `SMTP_SECURE=false` is the usual STARTTLS setting for port 587; use `true` for implicit TLS on port 465.
- WhatsApp requires both `WHATSAPP_CLOUD_API_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`.
- GitHub migration workflow secrets (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`) belong in GitHub Actions environment secrets, not in this file.

Do not configure a Promed remote project until its dedicated project reference and ownership have been verified.

## 7. Historical SQLite artifact review — unresolved

The initial repository commit contains `data/promed.db`, `data/promed.db-shm` and `data/promed.db-wal`. The current working tree excludes these files, but ordinary deletion does not remove historical Git blobs. A previous readiness report asserted that the files were empty of PHI/PII; that assertion has not been independently re-verified from the binary artifacts in this audit.

CI ran `scripts/audit-legacy-sqlite.py` against the initial commit with full Git history available. The count-only result found 47 tables and zero rows in potentially sensitive table-name categories (patients, users, appointments, encounters, diagnoses, prescriptions, laboratory orders, invoices, payments, claims, medical attachments and audit logs). Populated catalog/configuration rows included 6 doctors and 36 doctor schedules; these identities/schedules remain unverified and must not be treated as approved clinic master data. The script copies the DB and WAL/SHM files into a temporary runner directory and emits only table names and row counts. This is a table-name/count screen, not a semantic review of arbitrary configuration fields. If sensitive data is found, assess exposure, rotate affected credentials and coordinate a Git-history purge with collaborators. Do not rewrite shared Git history without a reviewed recovery plan.


## Public booking prerequisites

The public booking, appointment lookup, cancellation, rescheduling and availability APIs fail closed when their required Supabase configuration is absent. Do not use process-memory preview bookings as evidence of a persisted appointment.

A public doctor must be active, clinic-verified (`is_verified_profile = true`) and publicly listed (`is_publicly_listed = true`). Duty-physician placeholders are not bookable until clinic management has verified the clinician record. Add real doctor schedules through the approved clinic administration workflow; baseline initialization does not invent doctor shifts. Clinic opening hours are not a substitute for an approved doctor schedule.
