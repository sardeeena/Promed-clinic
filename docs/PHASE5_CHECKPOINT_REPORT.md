# Phase 5 Checkpoint — Promed Clinics

**Status: BLOCKED — verification must run on the repair pull request.**

## Confirmed defects addressed in the repair branch

- Insurance test fixture now targets the actual `insurance_providers.name` column defined by the migration and consumed by the API.
- CI uses the repository's committed Bun lockfile instead of npm cache and `npm ci`.
- CI runs typecheck, lint, PGlite migration/RLS tests, production build and Playwright route smoke checks.
- Migration workflow uses the same frozen Bun dependency installation.
- Supabase local PostgreSQL major version is aligned with the PGlite PostgreSQL 17 test environment.
- `.env.example` and setup documentation are refreshed and keep privileged keys server-side.

## Historical SQLite metadata audit — completed

The CI audit successfully inspected the initial SQLite database with its WAL/SHM sidecars. It counted 47 tables and found zero rows in potentially sensitive patient/staff/clinical/financial table categories. Configuration/catalog rows included six doctors and 36 schedules; those identities and schedules remain unverified and must not be published without clinic confirmation.

## Still requires evidence

- Successful GitHub Actions run on the repair pull request.
- Review of all test logs and any follow-up failures.
- Manual clinic confirmation of the six historical doctor records and 36 schedules before any public display.
- Decide whether to purge the now-count-audited SQLite Git blobs as defense-in-depth.
- Dedicated Promed Supabase project provisioning and staging verification.

No remote Supabase deployment or real patient-data migration is included in this checkpoint.
