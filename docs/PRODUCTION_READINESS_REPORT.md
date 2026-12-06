# Promed Clinics — Production Readiness & Verification Status

**Audit baseline:** `main` after PRs #1–#6.  
**Status:** Repository CI fixes and the latest code-hardening PRs are merged. PR #5's CI passed, and post-merge `main` run [47585433137](https://github.com/sardeeena/Promed-clinic/actions/runs/47585433137) also passed all steps. Phase 5 and production remain **not approved** because the dedicated remote database, legal/clinic approvals, backup restoration and live staging acceptance are not complete.

This report supersedes earlier completion claims where those claims are not supported by reproducible repository evidence or current GitHub Actions results.

## 1. Repository state confirmed

- Supabase migration implementation and nine SQL migration files are present on `main` (migrations 0001–0009), defining 76 public tables.
- The repository contains a Bun lockfile (`bun.lock`), not an npm lockfile.
- Source code includes Supabase Auth/SSR, PostgreSQL access and private Storage integration.
- `.env.example` documents application, Supabase, SMTP and WhatsApp configuration.
- The connected Supabase account currently lists no dedicated Promed project. The GitHub Supabase Preview check refers to a project reference not present in that connected project list and reports preview branches disabled; that reference has not been accessed or verified.
- No remote Promed migrations, Storage buckets, Auth settings, backups or production data have been verified.

## 2. CI failure investigation

The first GitHub Actions run failed during dependency setup because the workflow configured npm caching and ran `npm ci`, while the repository had only `bun.lock`. The failure occurred before TypeScript, lint, PGlite tests or production build. Therefore that run provides no pass/fail evidence for those later checks.

The repair PR #1 was merged as `cf9fdf056e0692aea4b16f92a68f69e6b515749d`; its post-merge run [47583303832](https://github.com/sardeeena/Promed-clinic/actions/runs/47583303832) passed. Subsequent PRs corrected the 76-table inventory, made patient registration and public booking transactional and identity-safe, hardened private attachment uploads and public appointment lookup, and replaced build-time Google font downloads with self-hosted font packages. PR #5 passed its complete CI run [47585233587](https://github.com/sardeeena/Promed-clinic/actions/runs/47585233587) and was merged. Its post-merge `main` run [47585433137](https://github.com/sardeeena/Promed-clinic/actions/runs/47585433137) completed successfully, including Playwright browser smoke checks.

## 3. Confirmed source defect

The insurance integration test inserted `name_en` and `name_ar` into `public.insurance_providers`. The migration defines `name` as the provider's required display-name column, and the insurance API reads that field. The fixture is corrected to use `name`. No bilingual database-column change is implied.

## 4. Verification requirements

The following checks passed on PR #5's final commit and its post-merge `main` run (47585433137):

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

## 5. Code and database integrity fixes now merged

- The authoritative migration inventory is nine ordered migrations creating exactly 76 public tables; the migration test asserts the exact count.
- Patient portal registration now creates the Auth-linked profile, patient chart, patient-profile link, patient role, medical-history shell and portal-access consent in one database transaction. Public self-registration cannot attach to a legacy chart using phone-number equality alone.
- Public appointment booking creates a new patient chart in the same transaction as the appointment. A failed booking rolls the patient insert back; a phone number cannot cause an anonymous visitor to book into another patient's chart.
- Private attachment uploads enforce file-size/MIME, role/category, branch and related-record ownership checks; incomplete metadata writes trigger cleanup/soft deletion.
- Public appointment lookup uses strict reference syntax, exact equality, keyed HMAC phone-rate limits and a minimized response that omits patient name and reason for visit.
- Cairo, Plus Jakarta Sans and IBM Plex Mono are now self-hosted through locked Fontsource dependencies, avoiding build-time Google Fonts network requests while preserving the font families.
- Interactive clinic, specialty, doctor, service, article, booking slot, and portal selection cards use a unified interactive surface system (`lib/interactive-ui.ts`, `components/InteractiveCard.tsx`) with visible borders, elevation/lift hover states, tactile active press states, accessible full-card overlay links (`after:inset-0` without nested anchors), directional `lucide-react` arrows/chevrons (AR RTL / EN LTR), >= 44px touch targets, keyboard `focus-visible` outlines, and `prefers-reduced-motion` safeguards, clearly separated from calm non-interactive informational cards.
- All UI source files, portal views, scripts, documentation, and seed data contain zero emojis and zero decorative Unicode symbol substitutes; visual indicators use `lucide-react` icons and semantic lists (`<ul>/<li>`), and all six `icon_key` values in `supabase/seed.sql` and `lib/public-data.ts` resolve cleanly in `components/SpecialtyIcon.tsx`.

These are source/CI verifications only. They do not prove live Supabase policies, Auth configuration or Storage behavior until a dedicated staging project is provisioned and tested.

## 6. PostgreSQL version consistency

The PGlite test dependency is on the PostgreSQL 17 line. The previous Supabase local configuration specified major version 15. The repair branch aligns the local Supabase database major version to 17 so the local migration target and PGlite integration environment are not knowingly divergent. Confirm the actual hosted Supabase PostgreSQL major version again when provisioning the dedicated project.

## 7. Historical SQLite repository exposure — unresolved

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

## 8. Supabase provisioning and live deployment — not started

The dedicated Promed project must be created independently from all other business projects. Before connecting it:

- Verify organization, project reference, URL and region.
- Review migration diff and migration history.
- Verify PostgreSQL grants and RLS policies.
- Verify private Storage policies.
- Verify Auth redirect URLs, MFA and first-admin bootstrap.
- Establish database and independent Storage backup/restore procedures.
- Obtain the required privacy/legal review for health data and international hosting.

No real patient data may be introduced before these checks and a restoration drill have passed.

## 9. Environment variables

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

## 10. Current decision

**Phase 5 checkpoint: BLOCKED on the remaining non-CI gates: manual review of historical clinic master data, dedicated Promed Supabase provisioning, live Auth/RLS/Storage verification, email verification/SMTP setup, legal review of health-data and international-transfer notices, database and independent Storage backup/restore drills, and staging acceptance. PR #5 CI and post-merge `main` CI are green.**

**Remote deployment: NOT AUTHORIZED / NOT PERFORMED.**

Do not describe Promed Clinics as production-ready until these gates are supported by actual test logs and the dedicated remote project has passed staging acceptance. The patient-registration endpoint currently creates Auth users with `email_confirm: true`; implement and verify an actual email/OTP confirmation flow before real patient portal use. The current terms/privacy pages and portal-access checkbox are not a substitute for clinic/legal approval of health-data processing, retention, disclosure and international-transfer notices. The sample `promedclinics.com` domain in configuration remains unconfirmed and must not be used until ownership and redirect URLs are verified.


## 11. Public booking fail-closed safeguards (2026-12-06)

The latest code-hardening branch adds the following safeguards:

- Public booking, lookup, cancellation and rescheduling return HTTP 503 when the server-only Supabase configuration is unavailable. Process-memory preview bookings are no longer accepted or returned as real appointments.
- Public availability returns HTTP 503 unless both public and server-side Supabase configuration are present; it does not manufacture live availability from in-memory schedules or calculate slots without complete server-side booking/leave/holiday visibility.
- A public doctor must be active, explicitly clinic-verified, and publicly listed before public availability or booking endpoints accept the doctor ID. Doctor cards also render a non-interactive pending-verification status instead of a misleading Book action for unverified profiles. A specialty duty placeholder with `is_verified_profile = false` cannot be booked.
- Baseline catalog seeding now checks write errors, verifies required catalog tables before marking the seed complete, and returns a safe failure when a database operation fails.
- Baseline initialization no longer invents weekly doctor schedules for every active doctor. Clinician schedules must be entered and approved by clinic staff; clinic opening-hour defaults remain separate from doctor appointment schedules.
- Unit tests cover the public-booking eligibility predicate. CI must pass on the PR branch before merge.

These changes do not configure or modify any remote Supabase project. Existing unverified placeholders or historical generated schedule rows are not deleted; public API guards prevent unverified profiles from being booked. A clinic administrator must review and explicitly verify real clinician profiles and schedules before appointments can be accepted.
