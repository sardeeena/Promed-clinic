import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/connection';
import { authenticateRequest, hasAnyPermission, hasPermission } from '@/lib/auth/rbac';
import { hashPassword } from '@/lib/auth/crypto';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasAnyPermission(user, ['admin:settings', 'admin:users', 'cms:manage', 'audit:read'])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const mode = req.nextUrl.searchParams.get('mode');
  if (mode === 'backup') {
    if (!hasPermission(user, 'admin:settings')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const tables = (
      db
        .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC`)
        .all() as Array<{ name: string }>
    ).map((t) => t.name);

    const dump: Record<string, unknown[]> = {};
    for (const table of tables) {
      if (table === 'users') {
        dump[table] = db
          .prepare('SELECT id, branch_id, role_id, email, phone, full_name_en, full_name_ar, preferred_language, is_active, created_at FROM users')
          .all();
      } else {
        dump[table] = db.prepare(`SELECT * FROM "${table}"`).all();
      }
    }
    recordAuditLog(db, {
      user,
      action: 'DATABASE_BACKUP_EXPORTED',
      entityType: 'system',
      summary: `Exported verified JSON database backup (${tables.length} tables).`,
    });
    return NextResponse.json({ exportedAt: new Date().toISOString(), tablesCount: tables.length, dump });
  }

  const settings = db.prepare('SELECT * FROM clinic_settings ORDER BY category, key').all();
  const specialties = db.prepare('SELECT * FROM specialties ORDER BY display_order, id').all();
  const services = db
    .prepare(
      `SELECT sv.*, sp.name_en as specialty_en, sp.name_ar as specialty_ar
       FROM services sv JOIN specialties sp ON sp.id = sv.specialty_id
       ORDER BY sv.specialty_id, sv.id`
    )
    .all();
  const articles = db.prepare('SELECT * FROM articles ORDER BY published_at DESC').all();
  const faqs = db.prepare('SELECT * FROM faqs ORDER BY display_order, id').all();

  const users = hasPermission(user, 'admin:users')
    ? db
        .prepare(
          `SELECT u.id, u.email, u.phone, u.full_name_en, u.full_name_ar, u.is_active, u.mfa_enabled, u.last_login_at,
                  r.code as role_code, r.name_en as role_en, r.name_ar as role_ar
           FROM users u JOIN roles r ON r.id = u.role_id
           ORDER BY u.id ASC`
        )
        .all()
    : [];

  const roles = db.prepare('SELECT * FROM roles ORDER BY id ASC').all();
  const auditLogs = hasPermission(user, 'audit:read')
    ? db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 150').all()
    : [];

  const migrations = db.prepare('SELECT * FROM schema_migrations ORDER BY version ASC').all();

  return NextResponse.json({
    settings,
    specialties,
    services,
    articles,
    faqs,
    users,
    roles,
    auditLogs,
    migrations,
  });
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
    id: z.number().int().positive().optional(),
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
    id: z.number().int().positive().optional(),
    specialtyId: z.number().int().positive(),
    code: z.string().min(2).max(40),
    nameEn: z.string().min(2).max(160),
    nameAr: z.string().min(2).max(160),
    serviceType: z.enum(['consultation', 'procedure', 'lab_test', 'package']).default('consultation'),
    defaultPricePiastres: z.number().int().min(0),
    durationMinutes: z.number().int().min(5).max(180).default(30),
    isActive: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('upsert_article'),
    id: z.number().int().positive().optional(),
    specialtyId: z.number().int().positive().nullable().optional(),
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
    linkDoctorId: z.number().int().positive().optional(),
  }),
  z.object({
    action: z.literal('toggle_user_active'),
    userId: z.number().int().positive(),
    isActive: z.boolean(),
  }),
]);

export async function POST(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = AdminActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid admin payload', issues: parsed.error.issues }, { status: 400 });
  }

  const p = parsed.data;

  if (p.action === 'update_setting') {
    if (!hasPermission(user, 'admin:settings')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    db.prepare(
      `UPDATE clinic_settings SET value = ?, verification_status = ?, updated_by = ?, updated_at = datetime('now') WHERE key = ?`
    ).run(p.value, p.verificationStatus, user.id, p.key);
    recordAuditLog(db, {
      user,
      action: 'CLINIC_SETTING_UPDATED',
      entityType: 'clinic_setting',
      entityId: p.key,
      summary: `Updated setting '${p.key}' (${p.verificationStatus})`,
    });
    return NextResponse.json({ ok: true });
  }

  if (p.action === 'upsert_specialty') {
    if (!hasPermission(user, 'cms:manage')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (p.id) {
      db.prepare(
        `UPDATE specialties SET slug = ?, name_en = ?, name_ar = ?, short_desc_en = ?, short_desc_ar = ?, overview_en = ?, overview_ar = ?, icon_key = ?, is_active = ? WHERE id = ?`
      ).run(
        p.slug.trim(),
        p.nameEn.trim(),
        p.nameAr.trim(),
        p.shortDescEn.trim(),
        p.shortDescAr.trim(),
        p.overviewEn.trim(),
        p.overviewAr.trim(),
        p.iconKey,
        p.isActive ? 1 : 0,
        p.id
      );
      return NextResponse.json({ specialtyId: p.id });
    }
    const res = db
      .prepare(
        `INSERT INTO specialties (slug, name_en, name_ar, short_desc_en, short_desc_ar, overview_en, overview_ar, icon_key, is_active, display_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 99)`
      )
      .run(
        p.slug.trim(),
        p.nameEn.trim(),
        p.nameAr.trim(),
        p.shortDescEn.trim(),
        p.shortDescAr.trim(),
        p.overviewEn.trim(),
        p.overviewAr.trim(),
        p.iconKey,
        p.isActive ? 1 : 0
      );
    recordAuditLog(db, {
      user,
      action: 'SPECIALTY_SAVED',
      entityType: 'specialty',
      entityId: Number(res.lastInsertRowid),
      summary: `Saved specialty ${p.nameEn}`,
    });
    return NextResponse.json({ specialtyId: Number(res.lastInsertRowid) }, { status: 201 });
  }

  if (p.action === 'upsert_service') {
    if (!hasPermission(user, 'cms:manage')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (p.id) {
      db.prepare(
        `UPDATE services SET specialty_id = ?, code = ?, name_en = ?, name_ar = ?, service_type = ?, default_price_piastres = ?, duration_minutes = ?, is_active = ? WHERE id = ?`
      ).run(
        p.specialtyId,
        p.code.trim().toUpperCase(),
        p.nameEn.trim(),
        p.nameAr.trim(),
        p.serviceType,
        p.defaultPricePiastres,
        p.durationMinutes,
        p.isActive ? 1 : 0,
        p.id
      );
      return NextResponse.json({ serviceId: p.id });
    }
    const res = db
      .prepare(
        `INSERT INTO services (specialty_id, code, name_en, name_ar, service_type, default_price_piastres, duration_minutes, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        p.specialtyId,
        p.code.trim().toUpperCase(),
        p.nameEn.trim(),
        p.nameAr.trim(),
        p.serviceType,
        p.defaultPricePiastres,
        p.durationMinutes,
        p.isActive ? 1 : 0
      );
    recordAuditLog(db, {
      user,
      action: 'SERVICE_SAVED',
      entityType: 'service',
      entityId: Number(res.lastInsertRowid),
      summary: `Saved service ${p.code} (${p.nameEn})`,
    });
    return NextResponse.json({ serviceId: Number(res.lastInsertRowid) }, { status: 201 });
  }

  if (p.action === 'upsert_article') {
    if (!hasPermission(user, 'cms:manage')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (p.id) {
      db.prepare(
        `UPDATE articles SET specialty_id = ?, slug = ?, title_en = ?, title_ar = ?, summary_en = ?, summary_ar = ?, content_en = ?, content_ar = ?, is_published = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(
        p.specialtyId ?? null,
        p.slug.trim(),
        p.titleEn.trim(),
        p.titleAr.trim(),
        p.summaryEn.trim(),
        p.summaryAr.trim(),
        p.contentEn.trim(),
        p.contentAr.trim(),
        p.isPublished ? 1 : 0,
        p.id
      );
      return NextResponse.json({ articleId: p.id });
    }
    const res = db
      .prepare(
        `INSERT INTO articles (specialty_id, slug, title_en, title_ar, summary_en, summary_ar, content_en, content_ar, is_published)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        p.specialtyId ?? null,
        p.slug.trim(),
        p.titleEn.trim(),
        p.titleAr.trim(),
        p.summaryEn.trim(),
        p.summaryAr.trim(),
        p.contentEn.trim(),
        p.contentAr.trim(),
        p.isPublished ? 1 : 0
      );
    return NextResponse.json({ articleId: Number(res.lastInsertRowid) }, { status: 201 });
  }

  if (p.action === 'create_staff_user') {
    if (!hasPermission(user, 'admin:users')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const roleRow = db.prepare('SELECT id FROM roles WHERE code = ?').get(p.roleCode) as { id: number } | undefined;
    const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
    if (!roleRow) return NextResponse.json({ error: 'Role not found' }, { status: 400 });

    try {
      const res = db
        .prepare(
          `INSERT INTO users (branch_id, role_id, email, phone, full_name_en, full_name_ar, password_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          branch.id,
          roleRow.id,
          p.email.trim().toLowerCase(),
          p.phone ?? null,
          p.fullNameEn.trim(),
          p.fullNameAr.trim(),
          hashPassword(p.password)
        );
      const userId = Number(res.lastInsertRowid);
      if (p.roleCode === 'doctor' && p.linkDoctorId) {
        db.prepare('UPDATE doctors SET user_id = ? WHERE id = ?').run(userId, p.linkDoctorId);
      }
      recordAuditLog(db, {
        user,
        action: 'STAFF_USER_CREATED',
        entityType: 'user',
        entityId: userId,
        summary: `Created ${p.roleCode} account (${p.email.trim().toLowerCase()})`,
      });
      return NextResponse.json({ userId }, { status: 201 });
    } catch {
      return NextResponse.json({ error: 'Email already exists' }, { status: 409 });
    }
  }

  if (!hasPermission(user, 'admin:users')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (p.userId === user.id && !p.isActive) {
    return NextResponse.json({ error: 'Cannot deactivate your own signed-in account.' }, { status: 400 });
  }
  db.prepare('UPDATE users SET is_active = ?, updated_at = datetime(\'now\') WHERE id = ?').run(
    p.isActive ? 1 : 0,
    p.userId
  );
  recordAuditLog(db, {
    user,
    action: 'STAFF_USER_STATUS_CHANGED',
    entityType: 'user',
    entityId: p.userId,
    summary: `Set user #${p.userId} active=${p.isActive}`,
  });
  return NextResponse.json({ ok: true });
}
