# Staff User Guide — Promed Clinics Hurghada

## 1. First-Run Sign-In & Security (`/portal/login`)
- On a freshly provisioned database, the clinic owner opens `/portal/login` and submits the one-time **Initial Super Admin Bootstrap** form. After the first `super_admin` is created, bootstrap locks permanently in PostgreSQL (`app_bootstrap_state`).
- Use **Admin, CMS & Audit** to create individual staff accounts (Receptionist, Doctor, Accountant, Insurance Coordinator, Clinic Manager). New staff can also use **Forgot Password** (`/portal/login`) to set or reset passwords safely via Supabase Auth email recovery links.
- Staff should enroll **TOTP MFA** from the sidebar footer (`Configure MFA`); once enrolled, sessions automatically require 6-digit authenticator verification (`AAL2`) before accessing any portal data.

## 2. Front Desk / Reception
- **Live Appointments & Queue**: Day, Week, and Month views synchronize in real time via Supabase Realtime (`appointments` & `waiting_list_entries`) for operational updates without exposing clinical notes.
- **Patients**: Search by name, file ID (`PRM-P-...`), phone, or filter International Visitors. Duplicate phone/email/passport alerts prevent duplicate charts unless explicitly confirmed.

## 3. Physicians & Laboratory (`/portal` → Medical Records & Lab)
- Doctors see only patients assigned via appointments, encounters, prescriptions, or lab orders (enforced in both API RBAC and PostgreSQL RLS).
- Record **Encounters** with diagnoses and sign to lock; signed records are immutable in PostgreSQL and post-sign updates must be recorded via **Clinical Record Amendments / Addenda**.
- Issue printable **Prescriptions**, create **Lab Orders**, review lab results, and upload/view private clinical attachments stored in encrypted Supabase Storage buckets.

## 4. Billing & Cash Drawer (`/portal` → Billing & Finance)
- Build itemized invoices in `EGP`, `USD`, `EUR`, or `GBP` backed by transactional `create_invoice_atomic`, `record_payment_atomic`, `record_refund_atomic`, and `close_daily_cash_atomic` RPCs.
- Insurer portions apply **only** when a patient policy has both verified positive eligibility and any required pre-authorisation/GOP.

## 5. Insurance & International Patient Desk
- Never treat an uploaded insurance card as proof of coverage. Log an explicit **Eligibility Verification** record first, track **Authorizations / GOP**, and manage claims through the 8-state pipeline (`draft` → `ready_for_submission` → `submitted` → `under_review` → `partially_approved` / `approved` → `rejected` → `paid`).
- Track **International Patient Desk** enquiries and coordinate passport/insurance documents securely (`insurance-docs` private bucket).

## 6. Notifications, Clinic Settings & Content Verification
- Open **Notifications** to send bilingual templates via live **Nodemailer SMTP** (Email) or **Meta WhatsApp Cloud API**; delivery logs record exact provider message IDs or `not_configured` status transparently.
- Open **Admin, CMS & Audit** to verify Hurghada contact details, hours, tariffs, clinicians (`is_verified_profile`), and audit logs.
