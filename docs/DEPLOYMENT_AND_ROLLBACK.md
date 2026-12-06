# Deployment, CI/CD & Rollback Runbook

## 1. GitHub Branching & CI/CD Gates (`.github/workflows/`)
- **Continuous Integration (`ci.yml`)**: Runs automatically on pull requests and branch pushes with Node.js 22:
  1. Legacy & Secret Guard (blocks `node:sqlite`, `promed_token`, `PROMED_ADMIN_PASSCODE`, or `SUPABASE_SECRET_KEY` in client components).
  2. TypeScript check (`bun run typecheck`).
  3. ESLint (`bun run lint`).
  4. Full local PGlite PostgreSQL + RLS + atomic RPC + domain test suite (`bun run test`).
  5. Next.js production build (`bun run build`).
- **Controlled Remote Migration Workflow (`deploy-migrations.yml`)**:
  - **Manual `workflow_dispatch` only** — never executes automatically against staging or production from unreviewed branches.
  - Serialized via `concurrency: { group: supabase-migrations-${environment}, cancel-in-progress: false }` so concurrent jobs cannot race on `supabase db push`.
  - Requires `backup_confirmed == true` and GitHub Environment reviewer approval before running against `production`.

---

## 2. Dedicated Supabase Project Setup (Phase 6 — Requires Checkpoint Approval)
1. Provision or link the dedicated Supabase project (`promed-clinics`) in an approved compliance region (see `SECURITY_AND_PRIVACY.md` §5).
2. Configure environment secrets in the hosting runtime & GitHub Environments:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (server-only)
   - `APP_URL`, `NEXT_PUBLIC_APP_URL`
   - Optional: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `WHATSAPP_CLOUD_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`
3. Run `deploy-migrations.yml` against `staging` first, execute `supabase/seed.sql`, register `internal.custom_access_token_hook`, and run full RLS/Storage/Auth smoke tests before `production`.
4. Deploy Next.js production container (`bun run build && bun run start` on port `3000`).

---

## 3. Rollback Procedure
1. **Application Rollback**: Re-deploy the previous known-good Next.js container/release artifact. Because schema migrations are additive and versioned in `supabase_migrations.schema_migrations`, backward-compatible app builds resume safely.
2. **Database + Storage Rollback (If Schema Must Be Reverted)**:
   - Place the app into maintenance mode to stop writes.
   - Restore the pre-migration encrypted PostgreSQL snapshot / PITR recovery point AND synchronize Private Storage objects to the matching pre-upgrade state (per `BACKUP_AND_RESTORATION.md`).
   - Verify `supabase migration list --linked`, row counts, attachment SHA-256 hashes, and RLS isolation before reopening traffic.
