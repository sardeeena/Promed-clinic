# Phase 5 Checkpoint — Promed Clinics

**Status: CI VERIFIED — repair PR #1 is merged and post-merge CI passed. Phase 5 remains BLOCKED on historical artifact assessment and live-clinic readiness gates.**

## Confirmed defects addressed and merged

- Insurance test fixture now targets the actual `insurance_providers.name` column defined by the migration and consumed by the API.
- CI uses the repository's committed Bun lockfile instead of npm cache and `npm ci`.
- CI runs typecheck, lint, PGlite migration/RLS tests, production build and Playwright route smoke checks.
- Migration workflow uses the same frozen Bun dependency installation.
- Supabase local PostgreSQL major version is aligned with the PGlite PostgreSQL 17 test environment.
- `.env.example` and setup documentation are refreshed and keep privileged keys server-side.

## Historical SQLite metadata audit — completed

The CI audit successfully inspected the initial SQLite database with its WAL/SHM sidecars. It counted 47 tables and found zero rows in potentially sensitive patient/staff/clinical/financial table categories. Configuration/catalog rows included six doctors and 36 schedules; those identities and schedules remain unverified and must not be published without clinic confirmation.

## CI evidence

- Repair PR #1 merged to `main` as `cf9fdf056e0692aea4b16f92a68f69e6b515749d`.
- Post-merge GitHub Actions run [47583303832](https://github.com/sardeeena/Promed-clinic/actions/runs/47583303832) completed successfully.
- Frozen Bun install, static security guard, TypeScript, ESLint, PGlite migration/RLS tests, Next.js production build, production-server startup and all Playwright route smoke checks passed.

## Still requires evidence
- Manual clinic confirmation of the six historical doctor records and 36 schedules before any public display.
- Decide whether to purge the now-count-audited SQLite Git blobs as defense-in-depth.
- Dedicated Promed Supabase project provisioning and staging verification.

No remote Supabase deployment or real patient-data migration is included in this checkpoint. A green CI run is not live deployment approval and does not authorize real patient data.
