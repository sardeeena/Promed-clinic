# Security, Privacy & Role-Based Access Control (RBAC)

## Authentication & Session Security
- Passwords hashed per-user with unique 16-byte random salts using Node `crypto.scryptSync`.
- Sessions are HMAC-SHA256 signed tokens (`SESSION_SECRET`) verified server-side on every protected request and checked against `users.is_active`.
- Client tokens stay strictly in JavaScript/React memory (`AuthProvider`); **never** written to `localStorage` or `sessionStorage`.
- Brute-force login protection rate-limits repeated failed sign-in attempts per IP + account.
- RFC 6238 TOTP Multi-Factor Authentication (MFA) is supported natively in `/portal` (`Configure TOTP MFA`).

## 7-Role RBAC Separation
- `super_admin`: Full clinic governance, settings, user RBAC, audit, and overrides.
- `clinic_manager`: Operations, tariffs, providers, schedules, audit, reconciliations, and authorized discounts/refunds (does **not** fabricate medical diagnoses).
- `receptionist`: Patient registration, duplicate screening, appointments, check-in queue, and administrative invoices. **Blocked** from viewing/editing clinical EMR notes, diagnoses, prescriptions, or clinical attachments (`emr:read`, `emr:write` denied).
- `doctor`: Scoped clinical access (`canDoctorAccessPatient`) to assigned/encountered patients only; writes signed encounters, addenda, diagnoses, prescriptions, and lab orders.
- `accountant`: Invoices, multi-currency payments, authorized refunds, clinic expenses, daily cash closing, and clinician revenue reports. **Blocked** from EMR clinical notes.
- `insurance_coordinator`: Insurers, patient policies, eligibility verification logs, pre-authorisations/GOP, claims pipeline, and International Patient Desk. **Blocked** from modifying EMR clinical findings.
- `patient`: Self-service portal scoped strictly to `user.patient_id` (own appointments, reviewed lab flags, invoices, and policies).

## Private File Storage & Auditability
- Uploaded attachments are verified by MIME type and extension, size-capped (10 MB), checksummed (`SHA-256`), and written outside `public/` with `path.resolve()` prefix confinement against path traversal.
- Downloads happen exclusively via `/api/attachments/[id]` with RBAC + attachment-category enforcement and private `Cache-Control: private, no-store` headers.
- All clinical access, billing mutations, claims transitions, setting edits, and file downloads write immutable rows to `audit_logs`.
