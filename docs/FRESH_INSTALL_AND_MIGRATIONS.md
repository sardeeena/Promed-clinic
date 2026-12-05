# Fresh Install & Database Migrations

## Runtime & Database Engine
Promed Clinics runs on **Next.js 15+ (App Router)** and **Node.js 22+**, using Node’s built-in `node:sqlite` (`DatabaseSync`) engine with foreign-key enforcement (`PRAGMA foreign_keys = ON`), WAL journaling (`PRAGMA journal_mode = WAL`), and ordered idempotent schema migrations.

## Fresh Startup Steps
1. Configure environment variables (or configure via AI Studio Secrets):
   - `GEMINI_API_KEY` (optional server-only secret if AI features are ever enabled)
   - `SESSION_SECRET` (recommended 32+ byte random string so staff/patient sessions survive server restarts)
   - `PROMED_ADMIN_PASSCODE` (recommended bootstrap passcode for claiming the initial Super Admin account)
   - `PROMED_DB_PATH` (defaults to `./data/promed.db`)
   - `PROMED_UPLOAD_DIR` (defaults to `./storage/medical_attachments`, outside `public/`)
2. Install dependencies and start the server:
   - `npm install`
   - `npm run build && npm run start` (or `npm run dev` in development on port 3000)
3. On first boot:
   - `runMigrations()` creates all 35 tables, indexes, and records applied versions in `schema_migrations`.
   - `seedInitialClinicData()` inserts the Hurghada branch, 7 RBAC roles & permissions, centrally editable `clinic_settings`, the 6 core specialties from the Promed Clinics banner, configurable duty clinician schedule slots (`is_verified_profile = 0`), financial categories, bilingual notification templates, FAQs, and health articles.
4. Claim Super Admin Access:
   - Navigate to `/portal/login`.
   - When `users` has zero staff accounts, the first-run bootstrap UI lets the clinic owner create the initial `super_admin` account.
   - No default password is ever shipped in source code.

## Zero-Fake-Data Policy on Seed
- Contact phone numbers, working hours, email, and address are flagged `verification_status = 'pending_confirmation'` in `clinic_settings` until clinic leadership confirms them in `/portal` → **Admin, CMS & Audit**.
- Duty clinician slots are flagged `is_verified_profile = 0` so no fabricated doctor names or degrees are ever shown.
- No insurance partners or patient testimonials are seeded as approved partnerships until verified and approved by staff.
