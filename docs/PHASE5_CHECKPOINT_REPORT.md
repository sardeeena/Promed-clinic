# Phase 5 Checkpoint — Promed Clinics

**Status: BLOCKED — verification must run on the repair pull request.**

## Confirmed defects addressed in the repair branch

- Insurance test fixture now targets the actual `insurance_providers.name` column defined by the migration and consumed by the API.
- CI uses the repository's committed Bun lockfile instead of npm cache and `npm ci`.
- CI runs typecheck, lint, PGlite migration/RLS tests, production build and Playwright route smoke checks.
- Migration workflow uses the same frozen Bun dependency installation.
- Supabase local PostgreSQL major version is aligned with the PGlite PostgreSQL 17 test environment.
- `.env.example` and setup documentation are refreshed and keep privileged keys server-side.

## Still requires evidence

- Successful GitHub Actions run on the repair pull request.
- Review of all test logs and any follow-up failures.
- Independent inspection of the historical SQLite database/WAL/SHM objects.
- Coordinated Git-history purge if sensitive information is found.
- Dedicated Promed Supabase project provisioning and staging verification.

No remote Supabase deployment or real patient-data migration is included in this checkpoint.
