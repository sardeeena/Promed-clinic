# Production Readiness & Go-Live Checklist — Promed Clinics

## Completed Engineering Readiness
- [x] **Design & Bilingual RTL/LTR Fidelity**: Arabic (`ar`, RTL) default + instant English (`en`, LTR) toggle, preserving the official Promed Clinics logo and approved visual design.
- [x] **No-Fabrication Compliance**: Zero invented clinician names/degrees, zero fabricated patient reviews, and zero unverified insurance partner claims.
- [x] **35-Table Relational SQLite Architecture**: Foreign keys, WAL mode, unique active appointment slot constraint (`idx_appointments_unique_active_slot`), integer-piastre financial accounting, and ordered migrations.
- [x] **7-Role RBAC & Security**: Memory-only Bearer tokens, `scrypt` password hashing, rate-limited login, TOTP MFA, doctor-patient scoping, receptionist clinical isolation, and private path-confined uploads.
- [x] **Honest Provider Integrations**: Email (Resend) and WhatsApp Cloud API adapters record explicit `not_configured` states unless real credentials are provided.
- [x] **Automated Unit & Workflow Tests**: Pure domain logic and end-to-end transactional DB workflows verified via `node:test`.

## Required Pre-Launch Actions by Clinic Leadership
Before opening public patient bookings in Hurghada:
1. **Sign In & Bootstrap Admin**: Visit `/portal/login` and claim the initial Super Admin account (and configure `SESSION_SECRET` + `PROMED_ADMIN_PASSCODE` in environment secrets).
2. **Confirm Pending Settings**: In `/portal` → **Admin, CMS & Audit**, review and confirm:
   - `phone_primary` (`010 25326395`)
   - `phone_secondary` (`010 05802003`)
   - `whatsapp_number` (`201025326395`)
   - `email_public` (`info@promedclinics.com`)
   - `address_en` / `address_ar`
   - `working_hours_en` / `working_hours_ar`
3. **Publish Verified Clinicians & Tariffs**: In **Doctors & Schedules**, enter actual clinician names, license numbers, verified qualifications, consultation fees, and shift hours, then mark `Verified Clinician Profile`.
4. **Configure Approved Insurers**: In **Insurance & Int’l Desk**, add contracted insurers and set `approval_status = approved` + `publicly_listed = true` only for signed contracts.
5. **Connect Messaging Providers (Optional)**: Set `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `WHATSAPP_ACCESS_TOKEN`, and `WHATSAPP_PHONE_NUMBER_ID` if automated external Email/WhatsApp delivery is desired.
