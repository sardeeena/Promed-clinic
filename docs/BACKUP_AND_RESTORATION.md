# Backup & Restoration Strategy — Supabase PostgreSQL + Private Storage

## 1. Critical recovery rule: database and Storage objects are separate

Supabase database backups include PostgreSQL data and metadata, including Auth database records, but **do not include the binary objects stored through the Storage API**. A restored public.medical_attachments row is not proof that its PDF/image object exists. PostgreSQL recovery and private-object recovery must be planned and tested together.

Official references:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- https://supabase.com/docs/guides/storage/s3/authentication

## 2. Managed database backup and Auth recovery

1. Confirm the selected Supabase plan and current backup features before provisioning. Current Supabase documentation describes daily backups for Pro, Team and Enterprise plans (with plan-dependent retention) and PITR as an add-on. If PITR is enabled, Supabase states that daily backups are no longer taken because PITR provides finer recovery granularity. Do not assume a retention period or recovery point that is not shown in the project's dashboard.
2. Before live patient data, approve an explicit RPO/RTO, retention schedule, recovery owner and budget. The targets below are clinic targets, not a guarantee from the hosting plan.
3. Treat Supabase managed backups/PITR or the supported project-clone workflow as the authoritative recovery path for Auth identities and other Supabase-managed database data. A normal supabase db dump excludes managed schemas such as auth, storage and extension schemas by default; it also omits data and custom roles unless the corresponding flags are supplied. **A CLI schema dump alone is not a complete patient-platform backup.**
4. For a supported logical application-data export, use the Supabase CLI and protect every output as sensitive data:

   ~~~bash
   supabase db dump --remote="$SUPABASE_DB_DIRECT_URL" -f roles.sql --role-only
   supabase db dump --remote="$SUPABASE_DB_DIRECT_URL" -f schema.sql
   supabase db dump --remote="$SUPABASE_DB_DIRECT_URL" -f data.sql --use-copy --data-only
   ~~~

   Review the generated files and CLI version before relying on them. Preserve migration history separately when cloning/moving a project, following the official Supabase backup/restore guide. Do not manually overwrite Supabase-managed auth or storage system objects with an arbitrary dump.

5. A restore to a new Supabase project may use the supported project-clone/restore workflow where available. Supabase documents that this can transfer Auth user data, but Storage objects and some project settings still require manual reconfiguration. Treat this workflow as a candidate until a complete isolated restore drill succeeds.

## 3. Preserve custom managed-schema policies and hooks

The application has custom policies on storage.objects and a custom Auth token hook. Keep their source in reviewed migrations and verify they are recreated on the target project.

- The nine checked-in migrations are the authoritative application schema and policy history.
- Before moving projects, compare remote customizations with the repository using the supported supabase db diff --remote workflow and review the output.
- Reapply Auth hook configuration, redirect URLs, MFA settings, SMTP settings and other dashboard-level Auth configuration explicitly.
- Do not assume a default CLI dump contains custom changes inside Supabase-managed schemas.

## 4. Independent private Storage object backup

Storage binary objects require a separate backup. Enable the S3 protocol in the project's Storage settings and generate an S3 access-key/secret-key pair. Supabase S3 access keys provide broad bucket access and bypass Storage RLS, so they are **server-side backup credentials only**. Store them in a secret manager; never put them in the browser, repository, or ordinary staff workstation.

Use the endpoint and region shown in the project's Storage S3 configuration. For Supabase hosted projects, the endpoint format is:

~~~text
https://<project-ref>.storage.supabase.co/storage/v1/s3
~~~

Configure an AWS CLI profile using the generated access key, secret key, endpoint and project region. The local destination below must be an access-restricted, encrypted-at-rest volume—not an unencrypted workstation folder.

~~~bash
export AWS_PROFILE="promed-storage-backup"
export SUPABASE_S3_ENDPOINT="https://<project-ref>.storage.supabase.co/storage/v1/s3"
export SUPABASE_S3_REGION="<region-shown-in-Supabase-Storage-S3-settings>"

mkdir -p /secure-backups/storage

for bucket in \
  medical-records \
  prescriptions \
  lab-reports \
  insurance-docs \
  clinical-attachments
do
  aws s3 sync "s3://\${bucket}" "/secure-backups/storage/\${bucket}" \
    --endpoint-url "$SUPABASE_S3_ENDPOINT" \
    --region "$SUPABASE_S3_REGION" \
    --no-progress
done

# Create a manifest on the encrypted volume before archiving.
find /secure-backups/storage -type f -print0 | sort -z | xargs -0 sha256sum \
  > /secure-backups/storage-manifest.sha256

# Encrypt the archive; GPG prompts for the passphrase.
tar -C /secure-backups -czf - storage storage-manifest.sha256 \
  | gpg --symmetric --cipher-algo AES256 \
      --output "promed-storage-$(date -u +%Y%m%dT%H%M%SZ).tar.gz.gpg"
~~~

Do not add --delete to the backup sync command. Verify the encrypted archive before removing the temporary mirror. Keep the encryption passphrase in an approved secret manager with recovery access separate from the backup archive.

## 5. Retention and recovery targets

| Data | Clinic target | Notes |
|---|---|---|
| PostgreSQL + Auth | RPO ≤ 5 minutes when approved PITR is enabled; otherwise use the actual managed-backup interval | Verify plan, PITR retention and latest recovery point in the dashboard |
| Private Storage objects | RPO ≤ 24 hours | Daily full/incremental mirror target; shorten interval if clinic volume requires it |
| Encrypted off-site logical/object archives | 90 days proposed | Subject to clinic retention policy, Egypt PDPL/legal review and approved storage location |

| Recovery objective | Clinic target |
|---|---|
| PostgreSQL/Auth RTO | ≤ 60 minutes |
| Private Storage object RTO | ≤ 90 minutes |

These are proposed operational targets. Do not claim they are met until measured in a timed restore drill.

## 6. Joint restoration and verification procedure

A backup is not verified until a restore succeeds against an isolated staging project.

1. **Select an isolated target.** Never test restore on the live production project. Confirm the target region, plan and access controls.
2. **Restore PostgreSQL and Auth** using the supported managed backup/PITR or project-clone process. If using logical application dumps, follow the current Supabase CLI restore procedure and preserve the target's managed Auth/Storage objects.
3. **Reapply reviewed migrations and project configuration.** Verify migration history, custom Auth hooks, redirect URLs, MFA settings, private bucket definitions and Storage RLS policies.
4. **Restore private objects.** Decrypt the object archive only on an encrypted, access-restricted host. Upload each bucket to the same bucket name and object path using the configured S3 endpoint. Do not make any medical bucket public.
5. **Reconcile database metadata and object files.**
   - Compare counts for patients, appointments, clinical encounters, invoices, payments, insurance claims and medical attachments.
   - Confirm every non-deleted medical_attachments row has an object at its recorded bucket_id/object_path.
   - Download a sample through the authorized application path and compare SHA-256 with public.medical_attachments.sha256_hash.
   - Verify all five buckets remain private and test patient/doctor/receptionist/accountant/insurance-coordinator access boundaries.
   - Verify restored Auth users can authenticate and that MFA, email settings and redirects behave as expected.
6. **Record sign-off.** Capture backup timestamp, restore point, restore duration, object counts, hash verification results, migration version, failed checks and approver. Do not reopen the clinic system until discrepancies are resolved.

## 7. Production gate

No live patient data until:
- a dedicated Promed Supabase project is approved and provisioned;
- database/Auth recovery and private-object recovery are both configured;
- an isolated end-to-end restoration drill passes;
- encryption keys and S3 credentials have controlled custody and rotation;
- retention and hosting location are approved by the clinic and legal/privacy reviewer.
