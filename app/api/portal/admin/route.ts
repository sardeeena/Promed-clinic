import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest, hasAnyPermission, hasPermission } from '@/lib/auth/rbac';
import { loadDefaultBranchId } from '@/lib/public-data';
import { recordAuditLog } from '@/lib/audit';
import { handleApiError, jsonNoStore } from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasAnyPermission(auth.user, ['admin:settings', 'admin:users', 'cms:manage', 'audit:read'])) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const admin = getSupabaseAdminClient();
    const mode = req.nextUrl.searchParams.get('mode');

    if (mode === 'backup') {
      if (!hasPermission(auth.user, 'admin:settings')) {
        return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      }

      const exportTables = [
        'organizations',
        'branches',
        'roles',
        'permissions',
        'role_permissions',
        'system_settings',
        'specialties',
        'services',
        'doctors',
        'doctor_schedules',
        'doctor_leaves',
        'holidays',
        'patients',
        'patient_medical_histories',
        'appointments',
        'waiting_list_entries',
        'clinical_encounters',
        'diagnoses',
        'clinical_record_amendments',
        'prescriptions',
        'prescription_items',
        'laboratory_orders',
        'laboratory_results',
        'medical_attachments',
        'insurance_providers',
        'insurance_plans',
        'patient_insurance_policies',
        'eligibility_checks',
        'authorizations',
        'guarantees_of_payment',
        'invoices',
        'invoice_items',
        'payments',
        'refunds',
        'expenses',
        'daily_reconciliations',
        'insurance_claims',
        'international_enquiries',
        'notification_templates',
        'articles',
        'faqs',
      ] as const;

      const results = await Promise.all(
        exportTables.map(async (table) => {
          const { data } = await admin.from(table).select('*');
          return [table, data ?? []] as const;
        })
      );

      const { data: profData } = await admin
        .from('profiles')
        .select('id, branch_id, email, phone, full_name_en, full_name_ar, preferred_language, is_active, mfa_enforced, created_at');

      const dump: Record<string, unknown[]> = {
        profiles: profData ?? [],
      };
      for (const [table, rows] of results) {
        dump[table] = rows;
      }

      await recordAuditLog({
        user: auth.user,
        action: 'DATABASE_BACKUP_EXPORTED',
        entityType: 'system',
        summary: `Exported verified JSON database snapshot (${Object.keys(dump).length} tables; private Storage objects backed up separately).`,
      });

      return jsonNoStore({
        exportedAt: new Date().toISOString(),
        tablesCount: Object.keys(dump).length,
        storageNote: 'Private Supabase Storage buckets must be backed up separately alongside this logical JSON export.',
        dump,
      });
    }

    const canUsers = hasPermission(auth.user, 'admin:users');
    const canAudit = hasPermission(auth.user, 'audit:read');

    const [
      { data: settings },
      { data: specialties },
      { data: serviceRows },
      { data: articles },
      { data: faqs },
      { data: roles },
      usersRes,
      auditRes,
    ] = await Promise.all([
      admin.from('system_settings').select('*').order('key', { ascending: true }),
      admin.from('specialties').select('*').order('display_order', { ascending: true }),
      admin
        .from('services')
        .select('*, specialties!inner(name_en, name_ar)')
        .order('specialty_id')
        .order('code'),
      admin.from('articles').select('*').order('published_at', { ascending: false }),
      admin.from('faqs').select('*').order('display_order', { ascending: true }),
      admin.from('roles').select('*').order('code', { ascending: true }),
      canUsers
        ? admin
            .from('profiles')
            .select('id, email, phone, full_name_en, full_name_ar, is_active, mfa_enforced, last_login_at, created_at, user_roles(is_primary, roles(code, name_en, name_ar))')
            .order('created_at', { ascending: true })
        : Promise.resolve({ data: [] }),
      canAudit
        ? admin.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(150)
        : Promise.resolve({ data: [] }),
    ]);

    const services = (serviceRows ?? []).map((sv) => {
      const sp = sv.specialties as unknown as { name_en: string; name_ar: string };
      return {
        ...sv,
        specialty_en: sp.name_en,
        specialty_ar: sp.name_ar,
      };
    });

    const users = (usersRes.data ?? []).map((u: Record<string, unknown>) => {
      const urArr = Array.isArray(u.user_roles) ? u.user_roles : [];
      const primary =
        (urArr.find((ur: { is_primary?: boolean }) => ur.is_primary) ?? urArr[0]) as
          | { roles?: { code?: string; name_en?: string; name_ar?: string } }
          | undefined;
      return {
        id: u.id,
        email: u.email,
        phone: u.phone,
        full_name_en: u.full_name_en,
        full_name_ar: u.full_name_ar,
        is_active: u.is_active,
        mfa_enabled: u.mfa_enforced,
        last_login_at: u.last_login_at,
        role_code: primary?.roles?.code ?? 'patient',
        role_en: primary?.roles?.name_en ?? 'Patient',
        role_ar: primary?.roles?.name_ar ?? 'مريض',
      };
    });

    return jsonNoStore({
      settings: settings ?? [],
      specialties: specialties ?? [],
      services,
      articles: articles ?? [],
      faqs: faqs ?? [],
      users,
      roles: roles ?? [],
      auditLogs: auditRes.data ?? [],
    });
  } catch (err) {
    return handleApiError(err, 'Unable to load admin workspace');
  }
}

const AdminActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update_setting'),
    key: z.string().min(2).max(100),
    value: z.string().max(1000),
    verificationStatus: z.enum(['pending_confirmation', 'confirmed']),
  }),
  z.object({
    action: z.literal('upsert_specialty'),
    id: z.string().uuid().optional(),
    slug: z.string().min(2).max(80),
    nameEn: z.string().min(2).max(140),
    nameAr: z.string().min(2).max(140),
    shortDescEn: z.string().min(4).max(300),
    shortDescAr: z.string().min(4).max(300),
    overviewEn: z.string().min(4).max(2000),
    overviewAr: z.string().min(4).max(2000),
    iconKey: z.string().max(40).default('stethoscope'),
    isActive: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('upsert_service'),
    id: z.string().uuid().optional(),
    specialtyId: z.string().uuid(),
    code: z.string().min(2).max(40),
    nameEn: z.string().min(2).max(160),
    nameAr: z.string().min(2).max(160),
    defaultPricePiastres: z.number().int().min(0),
    durationMinutes: z.number().int().min(5).max(240).default(30),
    isActive: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('upsert_article'),
    id: z.string().uuid().optional(),
    specialtyId: z.string().uuid().nullable().optional(),
    slug: z.string().min(2).max(120),
    titleEn: z.string().min(3).max(200),
    titleAr: z.string().min(3).max(200),
    summaryEn: z.string().min(5).max(400),
    summaryAr: z.string().min(5).max(400),
    contentEn: z.string().min(10).max(5000),
    contentAr: z.string().min(10).max(5000),
    isPublished: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('create_staff_user'),
    email: z.string().email().max(180),
    fullNameEn: z.string().min(2).max(120),
    fullNameAr: z.string().min(2).max(120),
    roleCode: z.enum([
      'super_admin',
      'clinic_manager',
      'receptionist',
      'doctor',
      'accountant',
      'insurance_coordinator',
    ]),
    password: z.string().min(8).max(128),
    phone: z.string().max(30).optional(),
    linkDoctorId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal('toggle_user_active'),
    userId: z.string().uuid(),
    isActive: z.boolean(),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });

    const parsed = AdminActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid admin payload', issues: parsed.error.issues }, { status: 400 });
    }

    const p = parsed.data;
    const admin = getSupabaseAdminClient();

    if (p.action === 'update_setting') {
      if (!hasPermission(auth.user, 'admin:settings')) return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      const { error: setErr } = await admin
        .from('system_settings')
        .update({
          value: p.value,
          verification_status: p.verificationStatus,
          updated_by: auth.user.id,
        })
        .eq('key', p.key);
      if (setErr) return jsonNoStore({ error: setErr.message }, { status: 400 });

      await recordAuditLog({
        user: auth.user,
        action: 'CLINIC_SETTING_UPDATED',
        entityType: 'system_setting',
        entityId: p.key,
        summary: `Updated setting '${p.key}' (${p.verificationStatus})`,
      });
      return jsonNoStore({ ok: true });
    }

    if (p.action === 'upsert_specialty') {
      if (!hasPermission(auth.user, 'cms:manage')) return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      const row = {
        slug: p.slug.trim(),
        name_en: p.nameEn.trim(),
        name_ar: p.nameAr.trim(),
        short_desc_en: p.shortDescEn.trim(),
        short_desc_ar: p.shortDescAr.trim(),
        overview_en: p.overviewEn.trim(),
        overview_ar: p.overviewAr.trim(),
        icon_key: p.iconKey,
        is_active: p.isActive,
      };
      if (p.id) {
        const { error: updErr } = await admin.from('specialties').update(row).eq('id', p.id);
        if (updErr) return jsonNoStore({ error: updErr.message }, { status: 400 });
        return jsonNoStore({ specialtyId: p.id });
      }
      const { data: created, error: insErr } = await admin
        .from('specialties')
        .insert({ ...row, display_order: 99 })
        .select('id')
        .single();
      if (insErr || !created) return jsonNoStore({ error: insErr?.message || 'Unable to save specialty' }, { status: 400 });
      await recordAuditLog({
        user: auth.user,
        action: 'SPECIALTY_SAVED',
        entityType: 'specialty',
        entityId: created.id,
        summary: `Saved specialty ${p.nameEn}`,
      });
      return jsonNoStore({ specialtyId: created.id }, { status: 201 });
    }

    if (p.action === 'upsert_service') {
      if (!hasPermission(auth.user, 'cms:manage')) return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      const row = {
        specialty_id: p.specialtyId,
        code: p.code.trim().toUpperCase(),
        name_en: p.nameEn.trim(),
        name_ar: p.nameAr.trim(),
        default_price_piastres: p.defaultPricePiastres,
        duration_minutes: p.durationMinutes,
        is_active: p.isActive,
      };
      if (p.id) {
        const { error: updErr } = await admin.from('services').update(row).eq('id', p.id);
        if (updErr) return jsonNoStore({ error: updErr.message }, { status: 400 });
        return jsonNoStore({ serviceId: p.id });
      }
      const { data: created, error: insErr } = await admin.from('services').insert(row).select('id').single();
      if (insErr || !created) return jsonNoStore({ error: insErr?.message || 'Unable to save service' }, { status: 400 });
      await recordAuditLog({
        user: auth.user,
        action: 'SERVICE_SAVED',
        entityType: 'service',
        entityId: created.id,
        summary: `Saved service ${p.code} (${p.nameEn})`,
      });
      return jsonNoStore({ serviceId: created.id }, { status: 201 });
    }

    if (p.action === 'upsert_article') {
      if (!hasPermission(auth.user, 'cms:manage')) return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      const row = {
        specialty_id: p.specialtyId ?? null,
        slug: p.slug.trim(),
        title_en: p.titleEn.trim(),
        title_ar: p.titleAr.trim(),
        summary_en: p.summaryEn.trim(),
        summary_ar: p.summaryAr.trim(),
        content_en: p.contentEn.trim(),
        content_ar: p.contentAr.trim(),
        is_published: p.isPublished,
        published_at: p.isPublished ? new Date().toISOString() : null,
        author_profile_id: auth.user.id,
      };
      if (p.id) {
        const { error: updErr } = await admin.from('articles').update(row).eq('id', p.id);
        if (updErr) return jsonNoStore({ error: updErr.message }, { status: 400 });
        return jsonNoStore({ articleId: p.id });
      }
      const { data: created, error: insErr } = await admin.from('articles').insert(row).select('id').single();
      if (insErr || !created) return jsonNoStore({ error: insErr?.message || 'Unable to save article' }, { status: 400 });
      return jsonNoStore({ articleId: created.id }, { status: 201 });
    }

    if (p.action === 'create_staff_user') {
      if (!hasPermission(auth.user, 'admin:users')) return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      const normalizedEmail = p.email.trim().toLowerCase();
      const branchId = auth.user.branch_id ?? (await loadDefaultBranchId(admin));
      const { data: roleRow } = await admin.from('roles').select('id').eq('code', p.roleCode).maybeSingle();
      if (!roleRow) return jsonNoStore({ error: 'Role not found' }, { status: 400 });

      const { data: authCreated, error: authErr } = await admin.auth.admin.createUser({
        email: normalizedEmail,
        password: p.password,
        email_confirm: true,
        user_metadata: {
          full_name_en: p.fullNameEn.trim(),
          full_name_ar: p.fullNameAr.trim(),
          role_code: p.roleCode,
        },
      });

      if (authErr || !authCreated.user) {
        return jsonNoStore({ error: authErr?.message || 'Email already exists or unable to create user' }, { status: 409 });
      }

      const newUserId = authCreated.user.id;
      const mfaRequired = ['super_admin', 'clinic_manager', 'doctor'].includes(p.roleCode);

      try {
        const { error: profErr } = await admin.from('profiles').insert({
          id: newUserId,
          branch_id: branchId,
          email: normalizedEmail,
          phone: p.phone?.trim() || null,
          full_name_en: p.fullNameEn.trim(),
          full_name_ar: p.fullNameAr.trim(),
          is_active: true,
          mfa_enforced: mfaRequired,
          requires_password_reset: true,
        });
        if (profErr) throw profErr;

        const { error: stfErr } = await admin.from('staff_profiles').insert({
          profile_id: newUserId,
          branch_id: branchId,
          job_title_en: p.roleCode,
          is_active: true,
        });
        if (stfErr) throw stfErr;

        const { error: urErr } = await admin.from('user_roles').insert({
          profile_id: newUserId,
          role_id: roleRow.id,
          branch_id: branchId,
          is_primary: true,
          assigned_by: auth.user.id,
        });
        if (urErr) throw urErr;

        if (p.roleCode === 'doctor' && p.linkDoctorId) {
          await admin.from('doctors').update({ profile_id: newUserId }).eq('id', p.linkDoctorId);
        }
      } catch (err) {
        await admin.auth.admin.deleteUser(newUserId);
        return jsonNoStore({ error: err instanceof Error ? err.message : 'Unable to provision staff profile' }, { status: 400 });
      }

      await recordAuditLog({
        user: auth.user,
        action: 'STAFF_USER_CREATED',
        entityType: 'profile',
        entityId: newUserId,
        summary: `Created ${p.roleCode} Supabase Auth & RBAC account (${normalizedEmail})`,
      });
      return jsonNoStore({ userId: newUserId }, { status: 201 });
    }

    if (!hasPermission(auth.user, 'admin:users')) return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    if (p.userId === auth.user.id && !p.isActive) {
      return jsonNoStore({ error: 'Cannot deactivate your own signed-in account.' }, { status: 400 });
    }

    await Promise.all([
      admin
        .from('profiles')
        .update({
          is_active: p.isActive,
          deactivated_at: p.isActive ? null : new Date().toISOString(),
          deactivated_reason: p.isActive ? null : `Deactivated by ${auth.user.email}`,
        })
        .eq('id', p.userId),
      admin.from('staff_profiles').update({ is_active: p.isActive }).eq('profile_id', p.userId),
      !p.isActive
        ? admin.from('user_sessions').update({ revoked_at: new Date().toISOString() }).eq('profile_id', p.userId)
        : Promise.resolve(),
      admin.auth.admin.updateUserById(p.userId, {
        ban_duration: p.isActive ? 'none' : '876000h',
      }),
    ]);

    await recordAuditLog({
      user: auth.user,
      action: 'STAFF_USER_STATUS_CHANGED',
      entityType: 'profile',
      entityId: p.userId,
      summary: `Set user ${p.userId} active=${p.isActive}`,
    });

    return jsonNoStore({ ok: true });
  } catch (err) {
    return handleApiError(err, 'Unable to process admin action');
  }
}
