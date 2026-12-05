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
   (`bun run test` boots isolated in-memory `@electric-sql/pglite` instances, applies `supabase/migrations/202612050001`–`0007` + `supabase/seed.sql`, and tests all RPCs, RLS policies, and Storage rules without touching any remote server.)
2. **Apply Schema to a Dedicated Supabase Project (only after explicit approval and a verified backup)**:
   ```bash
   supabase --version
   supabase --help
   supabase link --project-ref <PROMED_PROJECT_REF>
   supabase migration list --linked
   supabase db push --linked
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

## 3. Migration History (`supabase/migrations/`)
| Migration File | Scope |
|---|---|
| `202612050001_extensions_and_core_rbac.sql` | Extensions, `internal` schema, branches, roles/permissions, profiles, bootstrap lock, `system_settings`, JWT token hook |
| `202612050002_clinic_scheduling_and_patients.sql` | Specialties, services, doctors, schedules/leaves/holidays, normalized patients, appointments + active unique slot index, waiting list |
| `202612050003_emr_lab_and_attachments.sql` | Signed-immutable EMR encounters, amendments, diagnoses, prescriptions, lab orders/results, medical attachments, retention records |
| `202612050004_insurance_and_finance.sql` | Insurers, plans, policies, eligibility checks, authorizations/GOP, piastre invoices/payments/refunds/expenses/closings, claims |
| `202612050005_cms_notifications_audit_and_rpcs.sql` | International enquiries, notifications & deliveries, articles, FAQs, immutable `audit_logs`, `rate_limits`, 9 atomic RPCs |
| `202612050006_grants_and_rls_policies.sql` | Zero-default REVOKE baseline, minimal `GRANT` matrix, `FORCE ROW LEVEL SECURITY` on all 62 tables, role/ownership policies |
| `202612050007_storage_buckets_and_rls.sql` | 5 private Storage buckets (10 MiB, PDF/JPEG/PNG/WEBP) and strict `storage.objects` RLS |

---

## 4. Legacy SQLite Inspection & Data Migration Policy (Part O)
Before deleting legacy SQLite artifacts (`data/promed.db`, `-shm`, `-wal`), a non-destructive row-count inspection was performed across all 46 tables:
- **Zero real or synthetic PHI/PII found**: `patients = 0`, `users = 0`, `appointments = 0`, `encounters = 0`, `diagnoses = 0`, `prescriptions = 0`, `lab_orders = 0`, `invoices = 0`, `payments = 0`, `claims = 0`, `medical_attachments = 0`, `audit_logs = 0`.
- **Configuration seed only**: `branches = 1`, `roles = 7`, `permissions = 28`, `role_permissions = 88`, `system_settings/clinic_settings = 14`, `specialties = 6`, `services = 6`, `doctors = 6` (unverified duty slots), `doctor_schedules = 36`, `faqs = 4`, `articles = 3`, `financial_categories = 7`, `notification_templates = 5`.
- **Migration Decision**: Clean-start initialization using `supabase/migrations/` + `supabase/seed.sql`. Legacy SQLite code and empty database files were removed and ignored via `.gitignore`.
- **Future Legacy Account Import SOP (if an external SQLite/legacy export with `scrypt` users is ever imported)**:
  1. Never migrate `scrypt` hashes directly into `auth.users` or weaken password checks; create `auth.users` entries via `supabase.auth.admin.createUser` with temporary high-entropy secrets and `email_confirm: true`.
  2. Trigger `supabase.auth.admin.generateLink({ type: 'recovery', email })` (or `/portal/login` password reset) so each imported user sets a fresh password under Supabase Auth + re-enrolls TOTP MFA.
  3. Reconcile exact row counts, foreign keys, SHA-256 attachment checksums in Private Storage, and RLS isolation on staging before any production cutover.


---

## 5. CI package manager and reproducible verification

The repository contains `bun.lock`, not `package-lock.json`. GitHub Actions therefore installs Bun and runs `bun install --frozen-lockfile`. Do not configure npm dependency caching or run `npm ci` unless an npm lockfile is intentionally added and maintained.

CI runs locked dependency installation, static security checks, TypeScript, ESLint, the domain/PGlite PostgreSQL migration and RLS tests, the Next.js production build, then a local production-server Playwright smoke test.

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

Before production approval, inspect the original files in a controlled environment. If sensitive data is found, assess exposure, rotate affected credentials and coordinate a Git-history purge with collaborators. Do not rewrite shared Git history without a reviewed recovery plan.
