# Staff User Guide — Promed Clinics Hurghada

## 1. First-Run Sign-In (`/portal/login`)
- On a brand-new installation, the clinic administrator opens `/portal/login` and creates the initial **Super Admin** account.
- Once created, use **Admin, CMS & Audit** to issue individual accounts for Receptionists, Doctors, Accountants, Insurance Coordinators, and Clinic Managers.
- Each staff member should enable **Configure TOTP MFA** from the sidebar footer.

## 2. Front Desk / Reception
- **Appointments & Calendar**: Switch between Day, Week, and Month views; book appointments for registered patients; move arrived patients to **Check In** (`waiting`), and call them into consultation.
- **Patients**: Search by name, file ID (`PRM-P-...`), phone, or filter International Visitors. Duplicate phone/email/passport alerts prevent accidental duplicate records unless explicitly confirmed.

## 3. Physicians & Laboratory (`/portal` → Medical Records & Lab)
- Doctors see only patients assigned to their appointments/encounters.
- Record **Encounters** with ICD-10 / approved diagnoses and sign to lock; post-sign updates must be added via **Immutable Addenda**.
- Issue printable **Prescriptions** and create **Lab Orders**; lab staff/doctors enter results and flag abnormal values.

## 4. Billing & Cash Drawer (`/portal` → Billing & Finance)
- Build itemized invoices in `EGP`, `USD`, `EUR`, or `GBP`. Insurer portions are calculated **only** when the patient policy has both a verified positive eligibility check and any required pre-authorisation/GOP.
- Record partial or full payments, issue authorized refunds (`clinic_manager` / `accountant` / `super_admin`), log clinic expenses, and submit the **Daily Cash Closing** reconciliation at end of shift.

## 5. Insurance & International Patient Desk
- **Verify Before Confirming**: Never treat an uploaded insurance card as proof of coverage. Log an explicit **Eligibility Verification** reference first, record **Pre-Authorisation / GOP**, and manage claims through the 11-state pipeline (`draft` → `submitted` → `approved` / `rejected` → `paid` / `closed`).
- Track incoming **International Patient Desk** website enquiries and coordinate documents in Arabic or English.

## 6. Clinic Settings & Content Verification
- Open **Admin, CMS & Audit** to verify and mark contact phones, email, address, working hours, services tariffs, and verified clinician profiles as **Confirmed**.
