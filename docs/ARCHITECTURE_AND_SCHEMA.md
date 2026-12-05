# Promed Clinics — Architecture, Relational Data Model & Implementation Checklist

## 1. Environment & Technology Stack
- **Framework**: Next.js 15 (App Router, React 19, TypeScript strict mode)
- **Styling & Animation**: Tailwind CSS v4, `motion/react`, `lucide-react`, `Cairo` + `Plus Jakarta Sans` + `IBM Plex Mono` fonts
- **Database**: Embedded relational SQLite via Node.js built-in `node:sqlite` (`DatabaseSync`) with `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, parameterized prepared statements, ACID transactions (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`), and ordered migration versioning (`schema_migrations`).
- **Validation**: `zod` strict schema validation on all API inputs.
- **Authentication & Security**: Server-side `scrypt` password hashing with per-user salts, HMAC-SHA256 signed session tokens (`Authorization: Bearer` held in memory + secure API enforcement), optional RFC 6238 TOTP MFA for privileged accounts, RBAC matrix enforced on every API endpoint, private medical document storage outside `public/` with path traversal confinement, and immutable `audit_logs`.

## 2. Relational Data Model (35 Core Tables)
1. `schema_migrations` — Migration version tracking
2. `organizations` & `branches` — Multi-branch clinic hierarchy (Hurghada main branch seeded)
3. `roles`, `permissions`, `role_permissions`, `users` — 7 RBAC roles & accounts (`super_admin`, `clinic_manager`, `receptionist`, `doctor`, `accountant`, `insurance_coordinator`, `patient`)
4. `clinic_settings` — Centrally editable contact numbers, email, address, hours, currency, booking policies with `verification_status` (`pending_confirmation` / `confirmed`)
5. `specialties` & `services` — Configurable bilingual specialties & clinical/lab services with EGP tariffs
6. `doctors`, `doctor_schedules`, `doctor_leaves` — Clinician profiles (strictly verified flags), weekly schedules, appointment durations, leave overrides
7. `patients`, `patient_medical_history`, `consent_records` — Unique `PRM-P-XXXX` number, demographics, duplicate-matching fields, allergies/conditions/medications, consents
8. `appointments`, `waiting_list_entries` — Unique booking constraint (`doctor_id, appointment_date, start_time` for active statuses) preventing double-booking, reference codes, check-in & queue tracking
9. `encounters`, `encounter_addenda`, `diagnoses` — Structured EMR consultations with immutable addenda audit history
10. `prescriptions`, `prescription_items` — Licensed clinician prescriptions with medication, dosage, frequency, duration
11. `lab_orders`, `lab_results` — Laboratory requests, result summaries, review status, attachment references
12. `medical_attachments` — Private metadata & filesystem confinement keys for patient/clinical/insurance documents
13. `insurance_providers`, `insurance_plans`, `patient_policies` — Direct billing & reimbursement providers (strictly `pending_approval` until verified), plans, member cards & limits
14. `eligibility_checks`, `authorisations`, `gop_records` — Auditable eligibility verification, pre-authorisations, Guarantee of Payment tracking
15. `claims`, `claim_line_items` — Full 11-state claims lifecycle (`draft` through `closed`), resubmissions, rejections, approved amounts
16. `financial_categories`, `invoices`, `invoice_items`, `payments`, `refunds`, `expenses`, `daily_cash_closings` — Auditable integer-piastre accounting in EGP + multi-currency support
17. `international_enquiries` — Dedicated International Patient Desk workflow
18. `notification_templates`, `notifications` — Bilingual AR/EN templates & honest delivery log
19. `articles`, `faqs` — Bilingual CMS health education & FAQs
20. `audit_logs` — Immutable security, clinical, financial, and administrative event trail

## 3. Extracted Brand Identity
- **Primary Purple**: `#441A8D` (Top Bar & Active Nav), `#650B96` (CTA Buttons)
- **Logo Medical Blue**: `#206EB6`
- **Light Lavender Surfaces**: `#F4F1FA`, `#DCD1EE`
- **Dark Navy Headings**: `#0F172A`
- **Gold Accent (limited)**: `#D97706`
- **Logo Asset**: Exact supplied Promed Clinics emblem + wordmark (`/assets/aistudio/FB_IMG_1796487168309_4efac743.jpg` & tight crop `/assets/images/promed_logo_tight.png`)

## 4. Missing Clinic Information Requiring Client Confirmation
The following fields are stored centrally in `clinic_settings` and flagged `[Pending Confirmation]` in the Admin Panel until confirmed by Promed Clinics management:
1. Primary & secondary telephone numbers (`010 25326395`, `010 05802003`) — validity and department routing (Reception vs. WhatsApp vs. International Desk).
2. Official email (`info@promedclinics.com`) & WhatsApp Business number.
3. Exact street number/landmarks on El-Nasr Street, Hurghada, and Google Maps coordinates.
4. Official working hours per day and holiday schedule.
5. Verified roster of doctors (full names, medical syndicate registration, degrees, languages spoken, exact clinic shifts).
6. Verified direct-billing insurance provider contracts and signed TPA agreements (no insurer is advertised as approved until verified in Admin).
7. Consultation, procedure, and laboratory tariff schedule in EGP.
8. Bilingual Arabic/English medical disclaimer, privacy officer contact, and cancellation policy hours.
