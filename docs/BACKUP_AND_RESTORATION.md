# Backup & Restoration Guide

## Data Stored on Disk
1. **Relational SQLite Database**: `PROMED_DB_PATH` (default `./data/promed.db`, plus `-wal` and `-shm` files while active).
2. **Private Medical Attachments**: `PROMED_UPLOAD_DIR` (default `./storage/medical_attachments/`), containing SHA-256 checksummed patient reports, lab PDFs, passports, and insurance cards stored outside `public/`.

## Creating Backups
### Option A — In-Portal Verified JSON Export
- Sign in as `super_admin` or `clinic_manager`.
- Open `/portal` → **Admin, CMS & Audit** → click **Export Verified JSON Backup**.
- Exports all relational tables (with `users.password_hash` and `users.mfa_secret` stripped for security) and records a `DATABASE_BACKUP_EXPORTED` entry in `audit_logs`.

### Option B — Consistent SQLite File Snapshot (Production)
Because WAL mode is enabled, use SQLite’s online backup or checkpoint command rather than copying an active `-wal` inconsistently:
```bash
sqlite3 data/promed.db ".backup '/backups/promed-$(date +%F).db'"
tar -czf "/backups/promed-attachments-$(date +%F).tar.gz" storage/medical_attachments/
```

## Restoration Procedure
1. Stop the Node.js application process cleanly so no writes are open.
2. Restore both the SQLite database file and the matching `storage/medical_attachments/` directory (checksums in `medical_attachments.checksum_sha256` match filenames on disk).
3. Verify integrity before starting the app:
   ```bash
   sqlite3 data/promed.db "PRAGMA integrity_check;"
   ```
4. Start the server (`npm run start`); `runMigrations()` automatically checks `schema_migrations` and applies any newer schema versions non-destructively.
