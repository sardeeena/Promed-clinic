# Deployment & Rollback Runbook

## Pre-Deployment Checklist
1. Confirm Secrets are set in runtime environment:
   - `SESSION_SECRET` (required for multi-restart token stability)
   - `PROMED_ADMIN_PASSCODE` (if deploying before initial admin bootstrap)
   - Optional notification secrets: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`
2. Verify build & tests pass cleanly:
   - `npx tsx --test lib/domain/*.test.ts`
   - `npm run lint`
   - `npm run build`
3. Ensure persistent volume mounts exist for `./data` (SQLite DB) and `./storage/medical_attachments` (uploaded patient files).

## Deployment
- Next.js runs in production via `npm run start` on port `3000`.
- `next.config.ts` keeps `node:sqlite` external (`serverExternalPackages: ['node:sqlite']`).

## Rollback Procedure
1. Capture a pre-rollback backup of `data/promed.db` and `storage/medical_attachments/`.
2. Redeploy the previous known-good build artifact.
3. Because database migrations are strictly additive and tracked via `schema_migrations`, backward-compatible application code resumes safely without dropping data; if a schema change must be reverted, restore the matching pre-upgrade SQLite snapshot from `BACKUP_AND_RESTORATION.md`.
