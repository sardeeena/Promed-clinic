# Phase 5 Checkpoint — Promed Clinics

**Status: CODE HARDENING MERGED — PRs #1–#6 are merged. PR #5's full CI passed; post-merge `main` CI run [47585433137](https://github.com/sardeeena/Promed-clinic/actions/runs/47585433137) also passed all steps, including browser smoke checks. Phase 5 and production remain BLOCKED on remote Supabase provisioning, clinic/legal approvals and live staging evidence.**

## Confirmed defects addressed and merged

- Insurance test fixture now targets the actual `insurance_providers.name` column defined by the migration and consumed by the API.
- CI uses the repository's committed Bun lockfile instead of npm cache and `npm ci`.
- CI runs typecheck, lint, PGlite migration/RLS tests, production build and Playwright route smoke checks.
- Migration workflow uses the same frozen Bun dependency installation.
- Supabase local PostgreSQL major version is aligned with the PGlite PostgreSQL 17 test environment.
- `.env.example` and setup documentation are refreshed and keep privileged keys server-side.
- The migration inventory is now nine ordered SQL migrations and exactly 76 public tables; fresh-install documentation and tests are aligned.
- Patient registration and public booking now use service-role-only transactional RPCs; no unverified phone-number match can attach an account or anonymous booking to an existing patient chart.
- Attachment upload authorization, branch/record linking and metadata rollback were hardened.
- Public appointment lookup now uses exact reference matching, keyed HMAC phone rate limits and a minimal response.
- Brand fonts are self-hosted via the locked Bun dependencies, so production builds no longer depend on fetching Google Fonts.

## Historical SQLite metadata audit — completed

The CI audit successfully inspected the initial SQLite database with its WAL/SHM sidecars. It counted 47 tables and found zero rows in potentially sensitive patient/staff/clinical/financial table categories. Configuration/catalog rows included six doctors and 36 schedules; those identities and schedules remain unverified and must not be published without clinic confirmation.

## CI evidence

- PR #1 merged to `main`; post-merge run [47583303832](https://github.com/sardeeena/Promed-clinic/actions/runs/47583303832) passed.
- PR #2 corrected the schema inventory and strengthened the exact table-count assertion.
- PR #3 passed the patient-registration transaction, patient-link isolation, terms acceptance and service-role grant tests.
- PR #4 passed attachment authorization and integrity checks; post-merge run [47584392410](https://github.com/sardeeena/Promed-clinic/actions/runs/47584392410) passed.
- PR #6 passed lookup hardening tests; post-merge run [47584694223](https://github.com/sardeeena/Promed-clinic/actions/runs/47584694223) passed.
- PR #5 passed the complete CI run [47585233587](https://github.com/sardeeena/Promed-clinic/actions/runs/47585233587), including frozen Bun install, static security guard, TypeScript, ESLint, PGlite migration/RLS/atomic RPC tests, Next.js production build, production-server startup and Playwright route smoke checks. Its post-merge `main` run [47585433137](https://github.com/sardeeena/Promed-clinic/actions/runs/47585433137) completed successfully.

## Still requires evidence
- Manual clinic confirmation of the six historical doctor records and 36 schedules before any public display.
- Decide whether to purge the now-count-audited SQLite Git blobs as defense-in-depth.
- A dedicated Promed Supabase project must be provisioned and independently verified; no remote migrations have been applied.
- Implement real email/OTP confirmation (current registration code sets `email_confirm: true`) and verify SMTP/WhatsApp configuration.
- Clinic/legal approval of privacy, terms, health-data processing, retention and international-transfer notices.
- Confirm the actual clinic domain, redirect URLs, contact details and doctor/schedule master data.
- Complete database plus independent Storage backup/restore drills and live staging acceptance.

No remote Supabase deployment or real patient-data migration is included in this checkpoint. The connected Supabase project list does not contain a Promed project; an unverified GitHub Supabase Preview reference was not accessed. A green CI run is not live deployment approval and does not authorize real patient data.
