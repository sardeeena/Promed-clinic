# Backup & Restoration Strategy — Supabase PostgreSQL + Private Storage

## 1. Critical Architectural Rule: Separate Database & Storage Backups
**Supabase PostgreSQL backups (daily snapshots, `pg_dump`, and Point-in-Time Recovery / PITR) DO NOT include actual binary objects stored inside Supabase Storage buckets.**
Backing up only PostgreSQL captures `public.medical_attachments` metadata rows while leaving PDFs/images missing on restore. Therefore, **PostgreSQL backups and Private Storage object backups must be executed, encrypted, retained, and verified together**.

---

## 2. Database Backup Strategy
1. **Managed Supabase Automated Backups (Plan-Dependent)**:
   - Do **not** assume Free-tier capabilities match paid plans:
     - **Supabase Free**: No automated daily backup retention guarantee or PITR. Only suitable for non-PHI development/staging.
     - **Supabase Pro (Recommended Minimum for Staging)**: Daily automated backups + manual `pg_dump` before every migration.
     - **Supabase Pro + PITR Add-on (Mandatory Before Live Patient PHI)**: Enables **Point-in-Time Recovery (PITR)** to any second via WAL archiving (`RPO <= 5 minutes`, `RTO <= 1 hour`).
2. **Independent Encrypted Logical Dump (Off-Site / Pre-Migration Gate)**:
   Before running `deploy-migrations.yml` against production, capture a logical snapshot:
   ```bash
   pg_dump "$SUPABASE_DB_DIRECT_URL" \
     --format=custom \
     --no-owner \
     --schema=public \
     --schema=storage \
     --file="promed-db-$(date -u +%Y%m%dT%H%M%SZ).dump"

   # Encrypt with AES-256 before storing off-site
   gpg --symmetric --cipher-algo AES256 "promed-db-*.dump"
   ```

---

## 3. Independent Private Storage Object Backup
Do **not** rely on Storage object versioning while experimental/alpha features are unverified for production clinical recovery. Sync all 5 private buckets (`medical-records`, `prescriptions`, `lab-reports`, `insurance-docs`, `clinical-attachments`) independently using the Supabase Storage S3-compatible endpoint or verified service-role sync script to an encrypted secondary archive (e.g., encrypted S3/R2 bucket with SSE-KMS):
```bash
# Example S3-compatible encrypted bucket mirror using Supabase Storage S3 credentials
aws s3 sync s3://medical-records /secure-backups/storage/medical-records --endpoint-url "$SUPABASE_S3_ENDPOINT"
aws s3 sync s3://prescriptions /secure-backups/storage/prescriptions --endpoint-url "$SUPABASE_S3_ENDPOINT"
aws s3 sync s3://lab-reports /secure-backups/storage/lab-reports --endpoint-url "$SUPABASE_S3_ENDPOINT"
aws s3 sync s3://insurance-docs /secure-backups/storage/insurance-docs --endpoint-url "$SUPABASE_S3_ENDPOINT"
aws s3 sync s3://clinical-attachments /secure-backups/storage/clinical-attachments --endpoint-url "$SUPABASE_S3_ENDPOINT"

tar -cf - /secure-backups/storage | gzip | gpg --symmetric --cipher-algo AES256 > "promed-storage-$(date -u +%Y%m%dT%H%M%SZ).tar.gz.gpg"
```

---

## 4. Retention & Recovery Objectives (Before Live Patient Data)
| Tier | RPO Target | RTO Target | Minimum Retention |
|---|---|---|---|
| **PostgreSQL (PITR + Encrypted Logical Dumps)** | `<= 5 minutes` (PITR) | `<= 60 minutes` | 30 days PITR / 90 days encrypted off-site dumps (subject to Egypt PDPL clinical retention rules) |
| **Private Storage Objects** | `<= 24 hours` (hourly sync recommended at scale) | `<= 90 minutes` | Synchronized with clinical `data_retention_records` |

---

## 5. Joint Restoration & Verification Procedure
**A backup is NOT verified until a restoration drill succeeds against an isolated staging environment.**

1. **Provision/Select Isolated Verification Project**: Never test restore on production.
2. **Restore PostgreSQL**:
   - Restore Supabase PITR snapshot to a clean target timestamp, OR restore encrypted `.dump` via `pg_restore` into the isolated staging Postgres instance.
   - Verify `supabase migration list` matches expected migration history.
3. **Restore Private Storage Objects**:
   - Decrypt archive and upload objects into the matching private bucket paths (`{patientId}/{category}/{attachmentId}_{filename}`).
4. **Cross-Verify DB Metadata vs. Storage Objects & Integrity**:
   - Reconcile row counts across `patients`, `appointments`, `clinical_encounters`, `invoices`, `payments`, `insurance_claims`, and `medical_attachments`.
   - For sampled `medical_attachments` rows, download each object via `/api/attachments/[id]` and confirm the decrypted bytes produce the exact `sha256_hash` stored in `public.medical_attachments`.
   - Run RBAC/RLS verification queries ensuring private buckets (`public = false`) still reject unauthorized roles after restore.
5. **Document & Sign Off**: Record restoration timestamp, recovery duration, hash reconciliation count, and approver inside `audit_logs` / ops log.
