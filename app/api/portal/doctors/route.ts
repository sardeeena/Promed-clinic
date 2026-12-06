import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { normalizeHHMM } from '@/lib/domain/booking';
import { loadDefaultBranchId } from '@/lib/public-data';
import { recordAuditLog } from '@/lib/audit';
import { handleApiError, jsonNoStore } from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'doctors:read')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const admin = getSupabaseAdminClient();
    const [{ data: docRows, error: docErr }, { data: specRows }, { data: schedRows }, { data: leaveRows }, { data: completedRows }] =
      await Promise.all([
        admin
          .from('doctors')
          .select('*')
          .order('created_at', { ascending: true }),
        admin
          .from('specialties')
          .select('id, name_en, name_ar, display_order'),
        admin
          .from('doctor_schedules')
          .select('*')
          .order('doctor_id', { ascending: true })
          .order('day_of_week', { ascending: true })
          .order('start_time', { ascending: true }),
        admin.from('doctor_leaves').select('*').order('start_date', { ascending: false }),
        admin.from('appointments').select('doctor_id').eq('status', 'completed'),
      ]);

    if (docErr) {
      return jsonNoStore({ error: docErr.message }, { status: 500 });
    }

    const specMap = new Map(
      (specRows ?? []).map((s) => [s.id, { name_en: s.name_en, name_ar: s.name_ar, display_order: s.display_order }])
    );

    const completedMap = new Map<string, number>();
    for (const row of completedRows ?? []) {
      completedMap.set(row.doctor_id, (completedMap.get(row.doctor_id) ?? 0) + 1);
    }

    const doctors = (docRows ?? [])
      .map((d) => {
        const s = specMap.get(d.specialty_id) ?? { name_en: '', name_ar: '', display_order: 999 };
        return {
          ...d,
          specialty_en: s.name_en,
          specialty_ar: s.name_ar,
          completed_consultations: completedMap.get(d.id) ?? 0,
          _order: s.display_order,
        };
      })
      .sort((a, b) => a._order - b._order)
      .map(({ _order, ...rest }) => rest);

    const schedules = (schedRows ?? []).map((s) => ({
      ...s,
      start_time: normalizeHHMM(String(s.start_time)),
      end_time: normalizeHHMM(String(s.end_time)),
      break_start: s.break_start ? normalizeHHMM(String(s.break_start)) : null,
      break_end: s.break_end ? normalizeHHMM(String(s.break_end)) : null,
    }));

    return jsonNoStore({ doctors, schedules, leaves: leaveRows ?? [] });
  } catch (err) {
    return handleApiError(err, 'Unable to load doctors directory');
  }
}

const DoctorActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('upsert_doctor'),
    id: z.string().uuid().optional(),
    specialtyId: z.string().uuid(),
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
    doctorId: z.string().uuid(),
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    breakStart: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
    breakEnd: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
    slotDurationMinutes: z.number().int().min(10).max(120).default(30),
    isActive: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('add_leave'),
    doctorId: z.string().uuid(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().max(240).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'doctors:manage')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const parsed = DoctorActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid input', issues: parsed.error.issues }, { status: 400 });
    }

    const payload = parsed.data;
    const admin = getSupabaseAdminClient();

    if (payload.action === 'upsert_doctor') {
      const branchId = auth.user.branch_id ?? (await loadDefaultBranchId(admin));
      const row = {
        specialty_id: payload.specialtyId,
        display_name_en: payload.displayNameEn.trim(),
        display_name_ar: payload.displayNameAr.trim(),
        title_en: payload.titleEn ?? null,
        title_ar: payload.titleAr ?? null,
        qualifications_en: payload.qualificationsEn ?? null,
        qualifications_ar: payload.qualificationsAr ?? null,
        languages_spoken: payload.languagesSpoken,
        license_number: payload.licenseNumber ?? null,
        consultation_fee_piastres: payload.consultationFeePiastres,
        slot_duration_minutes: payload.slotDurationMinutes,
        is_verified_profile: payload.isVerifiedProfile,
        is_publicly_listed: payload.isPubliclyListed,
        is_active: payload.isActive,
        bio_en: payload.bioEn ?? null,
        bio_ar: payload.bioAr ?? null,
      };

      let doctorId = payload.id;
      if (doctorId) {
        const { error: updErr } = await admin.from('doctors').update(row).eq('id', doctorId);
        if (updErr) return jsonNoStore({ error: updErr.message }, { status: 400 });
      } else {
        const { data: created, error: insErr } = await admin
          .from('doctors')
          .insert({ ...row, branch_id: branchId })
          .select('id')
          .single();
        if (insErr || !created) return jsonNoStore({ error: insErr?.message || 'Unable to create doctor' }, { status: 400 });
        doctorId = created.id;
      }

      await admin.from('doctor_specialties').upsert(
        {
          doctor_id: doctorId,
          specialty_id: payload.specialtyId,
          is_primary: true,
        },
        { onConflict: 'doctor_id,specialty_id' }
      );

      await recordAuditLog({
        user: auth.user,
        action: 'DOCTOR_SAVED',
        entityType: 'doctor',
        entityId: doctorId,
        summary: `Saved doctor profile ${doctorId} (${payload.displayNameEn})`,
      });
      return jsonNoStore({ doctorId }, { status: 201 });
    }

    if (payload.action === 'set_schedule') {
      const { error: schedErr } = await admin.from('doctor_schedules').upsert(
        {
          doctor_id: payload.doctorId,
          day_of_week: payload.dayOfWeek,
          start_time: payload.startTime,
          end_time: payload.endTime,
          break_start: payload.breakStart ?? null,
          break_end: payload.breakEnd ?? null,
          slot_duration_minutes: payload.slotDurationMinutes,
          is_active: payload.isActive,
        },
        { onConflict: 'doctor_id,day_of_week,start_time' }
      );
      if (schedErr) return jsonNoStore({ error: schedErr.message }, { status: 400 });

      await recordAuditLog({
        user: auth.user,
        action: 'DOCTOR_SCHEDULE_UPDATED',
        entityType: 'doctor',
        entityId: payload.doctorId,
        summary: `Updated shift day=${payload.dayOfWeek} ${payload.startTime}-${payload.endTime}`,
      });
      return jsonNoStore({ ok: true });
    }

    const { error: leaveErr } = await admin.from('doctor_leaves').insert({
      doctor_id: payload.doctorId,
      start_date: payload.startDate,
      end_date: payload.endDate,
      reason: payload.reason ?? null,
      created_by: auth.user.id,
    });
    if (leaveErr) return jsonNoStore({ error: leaveErr.message }, { status: 400 });

    await recordAuditLog({
      user: auth.user,
      action: 'DOCTOR_LEAVE_ADDED',
      entityType: 'doctor',
      entityId: payload.doctorId,
      summary: `Added leave ${payload.startDate} to ${payload.endDate}`,
    });
    return jsonNoStore({ ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'Unable to update doctor schedule');
  }
}
