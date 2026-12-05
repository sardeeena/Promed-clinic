import type { DatabaseSync } from 'node:sqlite';
import type { NextRequest } from 'next/server';
import { verifySessionToken } from './crypto';

export type RoleCode =
  | 'super_admin'
  | 'clinic_manager'
  | 'receptionist'
  | 'doctor'
  | 'accountant'
  | 'insurance_coordinator'
  | 'patient';

export type PermissionCode =
  | 'dashboard:view'
  | 'patients:read'
  | 'patients:write'
  | 'appointments:read'
  | 'appointments:write'
  | 'doctors:read'
  | 'doctors:manage'
  | 'emr:read'
  | 'emr:write'
  | 'prescriptions:write'
  | 'lab:order'
  | 'lab:results_write'
  | 'attachments:read'
  | 'attachments:write'
  | 'billing:read'
  | 'billing:write'
  | 'billing:refund'
  | 'billing:reconcile'
  | 'expenses:write'
  | 'insurance:read'
  | 'insurance:write'
  | 'international:manage'
  | 'notifications:send'
  | 'cms:manage'
  | 'admin:users'
  | 'admin:settings'
  | 'audit:read'
  | 'patient_portal:self';

export const ROLE_DEFS: Array<{
  code: RoleCode;
  name_en: string;
  name_ar: string;
  description: string;
}> = [
  {
    code: 'super_admin',
    name_en: 'Super Administrator',
    name_ar: 'مدير النظام الأعلى',
    description: 'Full system configuration, user & role management, audit logs, and security settings.',
  },
  {
    code: 'clinic_manager',
    name_en: 'Clinic Manager',
    name_ar: 'مدير العيادة',
    description: 'Operational management, staff coordination, schedules, appointments, and financial overview.',
  },
  {
    code: 'receptionist',
    name_en: 'Receptionist',
    name_ar: 'موظف الاستقبال',
    description: 'Patient registration, appointment scheduling, check-in, waiting list, and front-desk billing.',
  },
  {
    code: 'doctor',
    name_en: 'Doctor',
    name_ar: 'طبيب',
    description: 'Assigned patient clinical records, consultations, diagnoses, prescriptions, and lab requests.',
  },
  {
    code: 'accountant',
    name_en: 'Accountant',
    name_ar: 'محاسب',
    description: 'Invoices, payments, refunds, expenses, daily cash closing, and financial reconciliation.',
  },
  {
    code: 'insurance_coordinator',
    name_en: 'Insurance Coordinator',
    name_ar: 'منسق التأمين والمرضى الدوليين',
    description: 'Insurance profiles, eligibility checks, pre-authorisations, GOP, claims, and international patient desk.',
  },
  {
    code: 'patient',
    name_en: 'Patient',
    name_ar: 'مريض',
    description: 'Self-service access to own profile, appointments, and authorized medical documents.',
  },
];

export const ALL_PERMISSIONS: Array<{ code: PermissionCode; module: string; description: string }> = [
  { code: 'dashboard:view', module: 'dashboard', description: 'View clinic management dashboard' },
  { code: 'patients:read', module: 'patients', description: 'View patient profiles' },
  { code: 'patients:write', module: 'patients', description: 'Register and update patient profiles' },
  { code: 'appointments:read', module: 'appointments', description: 'View appointment schedules & waiting list' },
  { code: 'appointments:write', module: 'appointments', description: 'Create, reschedule, check-in, and cancel appointments' },
  { code: 'doctors:read', module: 'doctors', description: 'View doctor directory and schedules' },
  { code: 'doctors:manage', module: 'doctors', description: 'Manage doctor profiles, schedules, and leaves' },
  { code: 'emr:read', module: 'emr', description: 'View clinical consultation notes and diagnoses' },
  { code: 'emr:write', module: 'emr', description: 'Create and amend clinical consultations and diagnoses' },
  { code: 'prescriptions:write', module: 'emr', description: 'Create and issue prescriptions' },
  { code: 'lab:order', module: 'laboratory', description: 'Order laboratory tests' },
  { code: 'lab:results_write', module: 'laboratory', description: 'Enter and review laboratory results' },
  { code: 'attachments:read', module: 'attachments', description: 'Download authorized medical attachments' },
  { code: 'attachments:write', module: 'attachments', description: 'Upload medical or insurance attachments' },
  { code: 'billing:read', module: 'finance', description: 'View invoices, payments, and balances' },
  { code: 'billing:write', module: 'finance', description: 'Create invoices and collect payments' },
  { code: 'billing:refund', module: 'finance', description: 'Authorize refunds and invoice discounts' },
  { code: 'billing:reconcile', module: 'finance', description: 'Perform daily cash closing and financial reconciliation' },
  { code: 'expenses:write', module: 'finance', description: 'Record clinic expenses' },
  { code: 'insurance:read', module: 'insurance', description: 'View insurance providers, policies, and claims' },
  { code: 'insurance:write', module: 'insurance', description: 'Verify eligibility, track GOP, and manage claims' },
  { code: 'international:manage', module: 'international', description: 'Manage international patient desk enquiries' },
  { code: 'notifications:send', module: 'notifications', description: 'Send and manage patient notifications' },
  { code: 'cms:manage', module: 'cms', description: 'Manage specialties, services, articles, and FAQs' },
  { code: 'admin:users', module: 'admin', description: 'Manage staff user accounts and role assignments' },
  { code: 'admin:settings', module: 'admin', description: 'Manage clinic configuration and settings' },
  { code: 'audit:read', module: 'security', description: 'Inspect immutable security and clinical audit logs' },
  { code: 'patient_portal:self', module: 'patient_portal', description: 'Access own patient profile, appointments, and authorized docs' },
];

export const ROLE_PERMISSIONS_MAP: Record<RoleCode, PermissionCode[]> = {
  super_admin: ALL_PERMISSIONS.map((p) => p.code),
  clinic_manager: [
    'dashboard:view',
    'patients:read',
    'patients:write',
    'appointments:read',
    'appointments:write',
    'doctors:read',
    'doctors:manage',
    'attachments:read',
    'billing:read',
    'billing:refund',
    'billing:reconcile',
    'expenses:write',
    'insurance:read',
    'international:manage',
    'notifications:send',
    'cms:manage',
    'admin:settings',
    'audit:read',
  ],
  receptionist: [
    'dashboard:view',
    'patients:read',
    'patients:write',
    'appointments:read',
    'appointments:write',
    'doctors:read',
    'attachments:write',
    'billing:read',
    'billing:write',
    'insurance:read',
    'notifications:send',
  ],
  doctor: [
    'dashboard:view',
    'patients:read',
    'appointments:read',
    'doctors:read',
    'emr:read',
    'emr:write',
    'prescriptions:write',
    'lab:order',
    'lab:results_write',
    'attachments:read',
    'attachments:write',
  ],
  accountant: [
    'dashboard:view',
    'patients:read',
    'billing:read',
    'billing:write',
    'billing:refund',
    'billing:reconcile',
    'expenses:write',
    'insurance:read',
  ],
  insurance_coordinator: [
    'dashboard:view',
    'patients:read',
    'patients:write',
    'appointments:read',
    'attachments:read',
    'attachments:write',
    'billing:read',
    'insurance:read',
    'insurance:write',
    'international:manage',
    'notifications:send',
  ],
  patient: ['patient_portal:self'],
};

export interface AuthenticatedUser {
  id: number;
  email: string;
  full_name_en: string;
  full_name_ar: string;
  role_code: RoleCode;
  branch_id: number | null;
  doctor_id: number | null;
  patient_id: number | null;
  permissions: Set<PermissionCode>;
}

export function loadAuthenticatedUser(db: DatabaseSync, userId: number): AuthenticatedUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.full_name_en, u.full_name_ar, u.branch_id, u.is_active, r.code as role_code
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?`
    )
    .get(userId) as
    | {
        id: number;
        email: string;
        full_name_en: string;
        full_name_ar: string;
        branch_id: number | null;
        is_active: number;
        role_code: RoleCode;
      }
    | undefined;

  if (!row || !row.is_active) return null;

  const permRows = db
    .prepare(
      `SELECT p.code
       FROM permissions p
       JOIN role_permissions rp ON rp.permission_id = p.id
       JOIN roles r ON r.id = rp.role_id
       WHERE r.code = ?`
    )
    .all(row.role_code) as Array<{ code: PermissionCode }>;

  const doc = db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(row.id) as { id: number } | undefined;
  const pat = db.prepare('SELECT id FROM patients WHERE user_id = ?').get(row.id) as { id: number } | undefined;

  return {
    id: row.id,
    email: row.email,
    full_name_en: row.full_name_en,
    full_name_ar: row.full_name_ar,
    role_code: row.role_code,
    branch_id: row.branch_id,
    doctor_id: doc?.id ?? null,
    patient_id: pat?.id ?? null,
    permissions: new Set(permRows.map((p) => p.code)),
  };
}

export function authenticateRequest(db: DatabaseSync, req: NextRequest): AuthenticatedUser | null {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;
  return loadAuthenticatedUser(db, payload.uid);
}

export function hasPermission(user: AuthenticatedUser | null, perm: PermissionCode): boolean {
  if (!user) return false;
  if (user.role_code === 'super_admin') return true;
  return user.permissions.has(perm);
}

export function hasAnyPermission(user: AuthenticatedUser | null, perms: PermissionCode[]): boolean {
  return perms.some((p) => hasPermission(user, p));
}

export function canDoctorAccessPatient(db: DatabaseSync, user: AuthenticatedUser, patientId: number): boolean {
  if (user.role_code === 'super_admin') return true;
  if (user.role_code !== 'doctor') return hasPermission(user, 'emr:read');
  if (!user.doctor_id) return false;

  const match = db
    .prepare(
      `SELECT 1 as ok FROM appointments WHERE patient_id = ? AND doctor_id = ?
       UNION
       SELECT 1 as ok FROM encounters WHERE patient_id = ? AND doctor_id = ?
       LIMIT 1`
    )
    .get(patientId, user.doctor_id, patientId, user.doctor_id);
  return Boolean(match);
}

export function canAccessPatientAttachment(
  db: DatabaseSync,
  user: AuthenticatedUser,
  patientId: number,
  category: string
): boolean {
  if (user.role_code === 'super_admin') return true;
  if (user.role_code === 'patient') {
    return user.patient_id === patientId;
  }
  if (user.role_code === 'doctor') {
    return canDoctorAccessPatient(db, user, patientId);
  }
  if (user.role_code === 'insurance_coordinator') {
    return hasPermission(user, 'attachments:read');
  }
  if (user.role_code === 'clinic_manager') {
    // Clinic manager operational oversight excludes raw clinical imaging unless needed; allow non-clinical or general operational docs
    return hasPermission(user, 'attachments:read') && category !== 'clinical_report';
  }
  return false;
}
