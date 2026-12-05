# Promed Clinics — Production Readiness & Verification Status

**Audit baseline:** Supabase migration commit and subsequent CI investigation.  
**Status:** The repair PR is merged and post-merge CI is green. Phase 5 and production remain **not approved** because historical SQLite artifact review, clinic master-data confirmation, dedicated Supabase provisioning and live staging acceptance remain outstanding.

This report supersedes earlier completion claims where those claims are not supported by reproducible repository evidence or current GitHub Actions results.

## 1. Repository state confirmed

- Supabase migration implementation and seven SQL migration files are present on `main`.
- The repository contains a Bun lockfile (`bun.lock`), not an npm lockfile.
- Source code includes Supabase Auth/SSR, PostgreSQL access and private Storage integration.
- `.env.example` documents application, Supabase, SMTP and WhatsApp configuration.
- A dedicated Promed Supabase project has not been provisioned or verified through the connected Supabase account.
- No remote Promed migrations, Storage buckets, Auth settings or production data have been verified.

## 2. CI failure investigation

The first GitHub Actions run failed during dependency setup because the workflow configured npm caching and ran `npm ci`, while the repository had only `bun.lock`. The failure occurred before TypeScript, lint, PGlite tests or production build. Therefore that run provides no pass/fail evidence for those later checks.

The repair branch switches CI and migration preflight to Bun with frozen-lockfile installation and adds a reproducible Playwright route smoke suite. The repair PR #1 was merged as `cf9fdf056e0692aea4b16f92a68f69e6b515749d`. Its post-merge push run completed successfully: [GitHub Actions run 47583303832](https://github.com/sardeeena/Promed-clinic/actions/runs/47583303832). All job steps passed, including Playwright browser smoke checks.

## 3. Confirmed source defect

The insurance integration test inserted `name_en` and `name_ar` into `public.insurance_providers`. The migration defines `name` as the provider's required display-name column, and the insurance API reads that field. The fixture is corrected to use `name`. No bilingual database-column change is implied.

## 4. Verification requirements

The following CI checks are now green on the merged `main` commit (run 47583303832):

- [x] Frozen Bun lockfile installation.
- [x] Static secret and legacy-artifact guard.
- [x] TypeScript typecheck.
- [x] ESLint.
- [x] Full domain and PGlite migration/RLS tests.
- [x] Next.js production build.
- [x] Production-server startup.
- [x] Playwright route smoke checks for public pages, insurance, patient portal and staff login.
- [x] Reviewed the post-merge job step summaries; all steps completed successfully.

Playwright smoke checks verify route responses, non-empty bodies and uncaught page errors. They do not replace authenticated role-isolation, patient-data access, Storage policy or live integration tests.

## 5. PostgreSQL version consistency

The PGlite test dependency is on the PostgreSQL 17 line. The previous Supabase local configuration specified major version 15. The repair branch aligns the local Supabase database major version to 17 so the local migration target and PGlite integration environment are not knowingly divergent. Confirm the actual hosted Supabase PostgreSQL major version again when provisioning the dedicated project.

## 6. Historical SQLite repository exposure — unresolved

The CI metadata-only audit successfully opened the original database together with its WAL/SHM sidecars and counted 47 tables. It found zero rows in the potentially sensitive table-name categories, including patients, users, appointments, encounters, diagnoses, prescriptions, lab orders, invoices, payments, claims, medical attachments and audit logs. Populated configuration/catalog tables included organizations (1), branches (1), roles (7), permissions (28), role_permissions (88), clinic_settings (14), specialties (6), services (6), doctors (6), doctor_schedules (36), FAQs (4), articles (3), financial_categories (7) and notification_templates (5). The six doctor records and their schedules are not verified clinic master data and must be confirmed before public display.

The initial Git commit includes:

- `data/promed.db`
- `data/promed.db-shm`
- `data/promed.db-wal`

They are absent from the current working tree, but remain reachable through Git history unless history is rewritten. The automated audit read the database together with its WAL/SHM sidecars and emitted table names and counts only; it did not read or print record values. This supports the conclusion that the listed patient/staff/clinical tables were empty at that commit, but it is not a full semantic review of every populated configuration/catalog row.

Required before production:

1. Manually review the six legacy doctor catalog rows and 36 schedules to establish whether they are synthetic placeholders or approved clinic master data; do not publish them until confirmed.
2. If any populated configuration/catalog values contain personal data or credentials, assess exposure and rotate affected secrets.
3. Decide with repository collaborators whether to purge the historical SQLite blobs as defense-in-depth even though the count-only screen found no populated patient/staff/clinical tables.
4. If a history purge is approved, coordinate the rewrite, communicate it to collaborators and verify all refs/tags and cached artifacts.
5. Confirm the files remain excluded by `.gitignore`.

Making a repository private or deleting files in a later commit does not erase historical copies.

## 7. Supabase provisioning and live deployment — not started

The dedicated Promed project must be created independently from all other business projects. Before connecting it:

- Verify organization, project reference, URL and region.
- Review migration diff and migration history.
- Verify PostgreSQL grants and RLS policies.
- Verify private Storage policies.
- Verify Auth redirect URLs, MFA and first-admin bootstrap.
- Establish database and independent Storage backup/restore procedures.
- Obtain the required privacy/legal review for health data and international hosting.

No real patient data may be introduced before these checks and a restoration drill have passed.

## 8. Environment variables

See `.env.example` and `FRESH_INSTALL_AND_MIGRATIONS.md`.

Application runtime values include:

- `APP_URL`
- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY` (server-only)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- `WHATSAPP_CLOUD_API_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `GEMINI_API_KEY` (optional)

GitHub migration deployment secrets are configured separately in GitHub Actions environments:

- `SUPABASE_ACCESS_TOKEN`
- `SUPABASE_DB_PASSWORD`
- `SUPABASE_PROJECT_REF`

Never commit real credentials or use another application's Supabase keys.

## 9. Current decision

**Phase 5 checkpoint: BLOCKED only on remaining non-CI gates, including historical SQLite artifact assessment, clinic master-data confirmation, dedicated Promed Supabase provisioning, live Auth/RLS/Storage verification, backup/restore drill, privacy/legal review and staging acceptance. The merged CI repair is green.**

**Remote deployment: NOT AUTHORIZED / NOT PERFORMED.**

Do not describe Promed Clinics as production-ready until verification items are supported by actual test logs and the dedicated remote project has passed staging acceptance.
