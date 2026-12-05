import type { NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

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
  id: string;
  email: string;
  full_name_en: string;
  full_name_ar: string;
  role_code: RoleCode;
  branch_id: string | null;
  doctor_id: string | null;
  patient_id: string | null;
  mfa_enforced: boolean;
  mfa_verified: boolean;
  aal: 'aal1' | 'aal2';
  permissions: Set<PermissionCode>;
}

export async function loadAuthenticatedUserById(
  userId: string,
  options?: { aal?: 'aal1' | 'aal2'; mfaVerified?: boolean }
): Promise<AuthenticatedUser | null> {
  const admin = getSupabaseAdminClient();
  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('id, branch_id, email, full_name_en, full_name_ar, is_active, mfa_enforced')
    .eq('id', userId)
    .maybeSingle();

  if (profErr || !profile || !profile.is_active) {
    return null;
  }

  const { data: userRole } = await admin
    .from('user_roles')
    .select('role_id, branch_id, roles!inner(code)')
    .eq('profile_id', userId)
    .eq('is_primary', true)
    .maybeSingle();

  const roleCode = ((userRole?.roles as unknown as { code?: RoleCode } | null)?.code) ?? 'patient';
  const branchId = userRole?.branch_id ?? profile.branch_id ?? null;

  let permCodes: PermissionCode[] = ROLE_PERMISSIONS_MAP[roleCode] ?? [];
  if (userRole?.role_id) {
    const { data: rpRows } = await admin
      .from('role_permissions')
      .select('permissions!inner(code)')
      .eq('role_id', userRole.role_id);
    if (rpRows && rpRows.length > 0) {
      permCodes = rpRows
        .map((r) => (r.permissions as unknown as { code?: PermissionCode } | null)?.code)
        .filter((c): c is PermissionCode => Boolean(c));
    }
  }

  const [{ data: doc }, { data: pat }] = await Promise.all([
    admin.from('doctors').select('id').eq('profile_id', userId).eq('is_active', true).maybeSingle(),
    admin.from('patients').select('id').eq('profile_id', userId).is('archived_at', null).maybeSingle(),
  ]);

  const aal = options?.aal ?? 'aal1';
  const mfaVerified = options?.mfaVerified ?? aal === 'aal2';

  return {
    id: profile.id,
    email: profile.email,
    full_name_en: profile.full_name_en,
    full_name_ar: profile.full_name_ar,
    role_code: roleCode,
    branch_id: branchId,
    doctor_id: doc?.id ?? null,
    patient_id: pat?.id ?? null,
    mfa_enforced: Boolean(profile.mfa_enforced),
    mfa_verified: mfaVerified,
    aal,
    permissions: new Set(permCodes),
  };
}

export async function authenticateRequest(
  req?: NextRequest,
  options?: { allowPartialMfa?: boolean }
): Promise<{ user: AuthenticatedUser; supabase: SupabaseClient } | null> {
  const supabase = await createSupabaseServerClient();
  const bearerHeader = req?.headers.get('authorization');
  const bearerToken = bearerHeader?.startsWith('Bearer ') ? bearerHeader.slice(7).trim() : null;

  const userRes = bearerToken
    ? await supabase.auth.getUser(bearerToken)
    : await supabase.auth.getUser();

  const authUser = userRes.data.user;
  if (userRes.error || !authUser) {
    return null;
  }

  // Check MFA assurance level from Supabase Auth
  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const currentAal = aalData?.currentLevel === 'aal2' ? 'aal2' : 'aal1';
  const nextAal = aalData?.nextLevel === 'aal2' ? 'aal2' : currentAal;

  const user = await loadAuthenticatedUserById(authUser.id, {
    aal: currentAal,
    mfaVerified: currentAal === 'aal2',
  });

  if (!user) return null;

  // Enforce verified AAL2 when user has enrolled a TOTP factor and session is only AAL1
  if (!options?.allowPartialMfa && nextAal === 'aal2' && currentAal !== 'aal2') {
    return null;
  }

  return { user, supabase };
}

export async function requireAuthenticatedUser(
  req?: NextRequest,
  options?: { allowPartialMfa?: boolean }
): Promise<{ user: AuthenticatedUser; supabase: SupabaseClient } | null> {
  return authenticateRequest(req, options);
}

export function hasPermission(user: AuthenticatedUser | null, perm: PermissionCode): boolean {
  if (!user) return false;
  if (user.role_code === 'super_admin') return true;
  return user.permissions.has(perm);
}

export function hasAnyPermission(user: AuthenticatedUser | null, perms: PermissionCode[]): boolean {
  return perms.some((p) => hasPermission(user, p));
}

export async function canDoctorAccessPatient(
  supabase: SupabaseClient,
  user: AuthenticatedUser,
  patientId: string
): Promise<boolean> {
  if (user.role_code === 'super_admin') return true;
  if (user.role_code !== 'doctor') return hasPermission(user, 'emr:read');
  if (!user.doctor_id) return false;

  const [{ data: appts }, { data: encs }, { data: labs }, { data: rxs }] = await Promise.all([
    supabase
      .from('appointments')
      .select('id')
      .eq('doctor_id', user.doctor_id)
      .eq('patient_id', patientId)
      .limit(1),
    supabase
      .from('clinical_encounters')
      .select('id')
      .eq('doctor_id', user.doctor_id)
      .eq('patient_id', patientId)
      .limit(1),
    supabase
      .from('laboratory_orders')
      .select('id')
      .eq('doctor_id', user.doctor_id)
      .eq('patient_id', patientId)
      .limit(1),
    supabase
      .from('prescriptions')
      .select('id')
      .eq('doctor_id', user.doctor_id)
      .eq('patient_id', patientId)
      .limit(1),
  ]);

  return Boolean(
    (appts && appts.length > 0) ||
      (encs && encs.length > 0) ||
      (labs && labs.length > 0) ||
      (rxs && rxs.length > 0)
  );
}

export async function canAccessPatientAttachment(
  supabase: SupabaseClient,
  user: AuthenticatedUser,
  patientId: string,
  category: string
): Promise<boolean> {
  if (user.role_code === 'super_admin') return true;
  if (user.role_code === 'patient') {
    return user.patient_id === patientId;
  }
  if (user.role_code === 'doctor') {
    return hasPermission(user, 'attachments:read') && (await canDoctorAccessPatient(supabase, user, patientId));
  }
  if (user.role_code === 'insurance_coordinator') {
    return (
      hasPermission(user, 'attachments:read') &&
      ['insurance_card', 'passport_id', 'gop_document'].includes(category)
    );
  }
  if (user.role_code === 'clinic_manager') {
    return (
      hasPermission(user, 'attachments:read') &&
      ['insurance_card', 'passport_id', 'gop_document', 'other'].includes(category)
    );
  }
  return false;
}
