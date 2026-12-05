import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, withTransaction } from '@/lib/db/connection';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'doctors:read')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const doctors = db
    .prepare(
      `SELECT d.*, s.name_en as specialty_en, s.name_ar as specialty_ar,
              (SELECT COUNT(*) FROM appointments a WHERE a.doctor_id = d.id AND a.status = 'completed') as completed_consultations
       FROM doctors d
       JOIN specialties s ON s.id = d.specialty_id
       ORDER BY s.display_order ASC, d.id ASC`
    )
    .all();

  const schedules = db.prepare('SELECT * FROM doctor_schedules ORDER BY doctor_id, day_of_week, start_time').all();
  const leaves = db.prepare('SELECT * FROM doctor_leaves ORDER BY start_date DESC').all();

  return NextResponse.json({ doctors, schedules, leaves });
}

const DoctorActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('upsert_doctor'),
    id: z.number().int().positive().optional(),
    specialtyId: z.number().int().positive(),
    displayNameEn: z.string().min(2).max(140),
    displayNameAr: z.string().min(2).max(140),
    titleEn: z.string().max(140).optional(),
    titleAr: z.string().max(140).optional(),
    qualificationsEn: z.string().max(300).optional(),
    qualificationsAr: z.string().max(300).optional(),
    languagesSpoken: z.string().max(120).default('Arabic, English'),
    licenseNumber: z.string().max(80).optional(),
    consultationFeePiastres: z.number().int().min(0).default(0),
    slotDurationMinutes: z.number().int().min(10).max(120).default(30),
    isVerifiedProfile: z.boolean().default(false),
    isPubliclyListed: z.boolean().default(true),
    isActive: z.boolean().default(true),
    bioEn: z.string().max(600).optional(),
    bioAr: z.string().max(600).optional(),
  }),
  z.object({
    action: z.literal('set_schedule'),
    doctorId: z.number().int().positive(),
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    slotDurationMinutes: z.number().int().min(10).max(120).default(30),
    isActive: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('add_leave'),
    doctorId: z.number().int().positive(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().max(240).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'doctors:manage')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const parsed = DoctorActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input', issues: parsed.error.issues }, { status: 400 });
  }

  const payload = parsed.data;
  if (payload.action === 'upsert_doctor') {
    const doctorId = withTransaction(db, () => {
      const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
      if (payload.id) {
        db.prepare(
          `UPDATE doctors
           SET specialty_id = ?, display_name_en = ?, display_name_ar = ?, title_en = ?, title_ar = ?,
               qualifications_en = ?, qualifications_ar = ?, languages_spoken = ?, license_number = ?,
               consultation_fee_piastres = ?, slot_duration_minutes = ?, is_verified_profile = ?,
               is_publicly_listed = ?, is_active = ?, bio_en = ?, bio_ar = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          payload.specialtyId,
          payload.displayNameEn.trim(),
          payload.displayNameAr.trim(),
          payload.titleEn ?? null,
          payload.titleAr ?? null,
          payload.qualificationsEn ?? null,
          payload.qualificationsAr ?? null,
          payload.languagesSpoken,
          payload.licenseNumber ?? null,
          payload.consultationFeePiastres,
          payload.slotDurationMinutes,
          payload.isVerifiedProfile ? 1 : 0,
          payload.isPubliclyListed ? 1 : 0,
          payload.isActive ? 1 : 0,
          payload.bioEn ?? null,
          payload.bioAr ?? null,
          payload.id
        );
        return payload.id;
      }

      const slug = `${payload.displayNameEn.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`;
      const res = db
        .prepare(
          `INSERT INTO doctors (branch_id, specialty_id, slug, display_name_en, display_name_ar, title_en, title_ar, qualifications_en, qualifications_ar, languages_spoken, license_number, consultation_fee_piastres, slot_duration_minutes, is_verified_profile, is_publicly_listed, is_active, bio_en, bio_ar)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          branch.id,
          payload.specialtyId,
          slug,
          payload.displayNameEn.trim(),
          payload.displayNameAr.trim(),
          payload.titleEn ?? null,
          payload.titleAr ?? null,
          payload.qualificationsEn ?? null,
          payload.qualificationsAr ?? null,
          payload.languagesSpoken,
          payload.licenseNumber ?? null,
          payload.consultationFeePiastres,
          payload.slotDurationMinutes,
          payload.isVerifiedProfile ? 1 : 0,
          payload.isPubliclyListed ? 1 : 0,
          payload.isActive ? 1 : 0,
          payload.bioEn ?? null,
          payload.bioAr ?? null
        );
      return Number(res.lastInsertRowid);
    });

    recordAuditLog(db, {
      user,
      action: 'DOCTOR_SAVED',
      entityType: 'doctor',
      entityId: doctorId,
      summary: `Saved doctor profile #${doctorId} (${payload.displayNameEn})`,
    });
    return NextResponse.json({ doctorId }, { status: 201 });
  }

  if (payload.action === 'set_schedule') {
    db.prepare(
      `INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, is_active)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(doctor_id, day_of_week, start_time) DO UPDATE SET
         end_time = excluded.end_time,
         slot_duration_minutes = excluded.slot_duration_minutes,
         is_active = excluded.is_active`
    ).run(
      payload.doctorId,
      payload.dayOfWeek,
      payload.startTime,
      payload.endTime,
      payload.slotDurationMinutes,
      payload.isActive ? 1 : 0
    );
    recordAuditLog(db, {
      user,
      action: 'DOCTOR_SCHEDULE_UPDATED',
      entityType: 'doctor',
      entityId: payload.doctorId,
      summary: `Updated shift day=${payload.dayOfWeek} ${payload.startTime}-${payload.endTime}`,
    });
    return NextResponse.json({ ok: true });
  }

  db.prepare(
    `INSERT INTO doctor_leaves (doctor_id, start_date, end_date, reason, created_by)
     VALUES (?, ?, ?, ?, ?)`
  ).run(payload.doctorId, payload.startDate, payload.endDate, payload.reason ?? null, user!.id);

  recordAuditLog(db, {
    user,
    action: 'DOCTOR_LEAVE_ADDED',
    entityType: 'doctor',
    entityId: payload.doctorId,
    summary: `Added leave ${payload.startDate} to ${payload.endDate}`,
  });
  return NextResponse.json({ ok: true }, { status: 201 });
}
