import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { getCairoTodayIso, getDoctorAvailableSlots, normalizeHHMM } from '@/lib/domain/booking';
import { loadDefaultBranchId } from '@/lib/public-data';
import { recordAuditLog } from '@/lib/audit';
import { handleApiError, jsonNoStore } from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'appointments:read')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const fromDate = req.nextUrl.searchParams.get('from') || getCairoTodayIso();
    const toDate = req.nextUrl.searchParams.get('to') || fromDate;
    const doctorIdParam = req.nextUrl.searchParams.get('doctorId');

    const admin = getSupabaseAdminClient();
    let query = admin
      .from('appointments')
      .select(
        `id, reference_code, branch_id, patient_id, doctor_id, specialty_id, source_code,
         appointment_date, start_time, end_time, status, reason_for_visit, notes, checked_in_at, created_at,
         patients!inner(patient_number, full_name, phone, is_international),
         doctors!inner(display_name_en, display_name_ar),
         specialties!inner(name_en, name_ar),
         waiting_list_entries(id, queue_number, priority, status, called_at, created_at)`
      )
      .gte('appointment_date', fromDate)
      .lte('appointment_date', toDate)
      .order('appointment_date', { ascending: true })
      .order('start_time', { ascending: true });

    if (auth.user.role_code === 'doctor' && auth.user.doctor_id) {
      query = query.eq('doctor_id', auth.user.doctor_id);
    } else if (doctorIdParam && z.string().uuid().safeParse(doctorIdParam).success) {
      query = query.eq('doctor_id', doctorIdParam);
    }

    const { data, error } = await query;
    if (error) {
      return jsonNoStore({ error: error.message }, { status: 500 });
    }

    const appointments = (data ?? []).map((a) => {
      const p = a.patients as unknown as {
        patient_number: string;
        full_name: string;
        phone: string;
        is_international: boolean;
      };
      const d = a.doctors as unknown as { display_name_en: string; display_name_ar: string };
      const s = a.specialties as unknown as { name_en: string; name_ar: string };
      const wArr = Array.isArray(a.waiting_list_entries)
        ? a.waiting_list_entries
        : a.waiting_list_entries
        ? [a.waiting_list_entries]
        : [];
      const w = wArr[0] as
        | { id?: string; queue_number?: number; priority?: string; status?: string; created_at?: string }
        | undefined;

      return {
        id: a.id,
        reference_code: a.reference_code,
        patient_id: a.patient_id,
        doctor_id: a.doctor_id,
        specialty_id: a.specialty_id,
        appointment_date: a.appointment_date,
        start_time: normalizeHHMM(String(a.start_time)),
        end_time: normalizeHHMM(String(a.end_time)),
        status: a.status,
        source: a.source_code,
        reason_for_visit: a.reason_for_visit,
        patient_number: p.patient_number,
        patient_name: p.full_name,
        patient_phone: p.phone,
        is_international: p.is_international,
        doctor_en: d.display_name_en,
        doctor_ar: d.display_name_ar,
        specialty_en: s.name_en,
        specialty_ar: s.name_ar,
        waiting_id: w?.id ?? null,
        queue_number: w?.queue_number ?? null,
        queue_priority: w?.priority ?? null,
        queue_status: w?.status ?? null,
        arrived_at: w?.created_at ?? null,
      };
    });

    return jsonNoStore({ appointments, fromDate, toDate });
  } catch (err) {
    return handleApiError(err, 'Unable to load appointments');
  }
}

const ReceptionCreateApptSchema = z.object({
  patientId: z.string().uuid(),
  doctorId: z.string().uuid(),
  specialtyId: z.string().uuid(),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  source: z.enum(['reception', 'international_desk', 'phone', 'whatsapp']).default('reception'),
  reasonForVisit: z.string().max(400).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'appointments:write')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const parsed = ReceptionCreateApptSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid appointment payload', issues: parsed.error.issues }, { status: 400 });
    }

    const d = parsed.data;
    const admin = getSupabaseAdminClient();
    const slots = await getDoctorAvailableSlots(admin, d.doctorId, d.appointmentDate);
    const slot = slots.find((s) => s.startTime === d.startTime);
    if (!slot || !slot.available) {
      return jsonNoStore(
        { error: 'Requested slot is not available (booked, past, or doctor on leave).' },
        { status: 409 }
      );
    }

    const branchId = auth.user.branch_id ?? (await loadDefaultBranchId(admin));
    const { data: rpcResult, error: rpcError } = await admin.rpc('book_appointment_atomic', {
      p_branch_id: branchId,
      p_doctor_id: d.doctorId,
      p_specialty_id: d.specialtyId,
      p_appointment_date: d.appointmentDate,
      p_start_time: slot.startTime,
      p_end_time: slot.endTime,
      p_source_code: d.source,
      p_status: 'confirmed',
      p_patient_id: d.patientId,
      p_reason_for_visit: d.reasonForVisit?.trim() || null,
      p_created_by: auth.user.id,
      p_enforce_schedule: true,
    });

    if (rpcError || !rpcResult) {
      return jsonNoStore({ error: rpcError?.message || 'Unable to book slot' }, { status: 409 });
    }

    const result = rpcResult as { appointmentId: string; referenceCode: string };
    await recordAuditLog({
      user: auth.user,
      action: 'APPOINTMENT_CREATED_RECEPTION',
      entityType: 'appointment',
      entityId: result.appointmentId,
      summary: `Booked ${result.referenceCode} for patient ${d.patientId} on ${d.appointmentDate} ${slot.startTime}`,
    });

    return jsonNoStore(result, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'Unable to book appointment', 409);
  }
}

const UpdateApptSchema = z.object({
  appointmentId: z.string().uuid(),
  status: z
    .enum([
      'requested',
      'confirmed',
      'checked_in',
      'waiting',
      'in_consultation',
      'completed',
      'cancelled',
      'no_show',
    ])
    .optional(),
  priority: z.enum(['normal', 'urgent']).optional(),
  newDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  newStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  cancellationReason: z.string().max(300).optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'appointments:write')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const parsed = UpdateApptSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid update payload', issues: parsed.error.issues }, { status: 400 });
    }

    const d = parsed.data;
    const admin = getSupabaseAdminClient();
    const { data: appt, error: fetchErr } = await admin
      .from('appointments')
      .select('id, reference_code, patient_id, doctor_id, appointment_date, status, checked_in_at')
      .eq('id', d.appointmentId)
      .maybeSingle();

    if (fetchErr || !appt) {
      return jsonNoStore({ error: 'Appointment not found' }, { status: 404 });
    }

    if (d.newDate && d.newStartTime) {
      const slots = await getDoctorAvailableSlots(admin, appt.doctor_id, d.newDate);
      const slot = slots.find((s) => s.startTime === d.newStartTime);
      if (!slot || !slot.available) {
        return jsonNoStore({ error: 'New slot is not available' }, { status: 409 });
      }
      const { error: reschedErr } = await admin.rpc('reschedule_appointment_atomic', {
        p_appointment_id: appt.id,
        p_new_date: d.newDate,
        p_new_start_time: slot.startTime,
        p_new_end_time: slot.endTime,
        p_actor_id: auth.user.id,
        p_reason: 'Rescheduled by reception staff',
      });
      if (reschedErr) {
        return jsonNoStore({ error: reschedErr.message }, { status: 409 });
      }
    }

    if (d.status === 'cancelled') {
      const { error: cancelErr } = await admin.rpc('cancel_appointment_atomic', {
        p_appointment_id: appt.id,
        p_actor_id: auth.user.id,
        p_cancelled_by_type: 'staff',
        p_reason: d.cancellationReason || 'Cancelled by reception',
      });
      if (cancelErr) {
        return jsonNoStore({ error: cancelErr.message }, { status: 409 });
      }
    } else if (d.status) {
      const updates: Record<string, unknown> = {
        status: d.status,
      };
      if (d.cancellationReason) updates.cancellation_reason = d.cancellationReason;
      if ((d.status === 'checked_in' || d.status === 'waiting') && !appt.checked_in_at) {
        updates.checked_in_at = new Date().toISOString();
      }
      if (d.status === 'completed') {
        updates.completed_at = new Date().toISOString();
      }

      const { error: updErr } = await admin.from('appointments').update(updates).eq('id', appt.id);
      if (updErr) {
        return jsonNoStore({ error: updErr.message }, { status: 500 });
      }

      await admin.from('appointment_status_history').insert({
        appointment_id: appt.id,
        previous_status: appt.status,
        new_status: d.status,
        changed_by: auth.user.id,
        reason: d.cancellationReason || null,
      });

      if (d.status === 'checked_in' || d.status === 'waiting') {
        const { data: existingQ } = await admin
          .from('waiting_list_entries')
          .select('id')
          .eq('appointment_id', appt.id)
          .maybeSingle();
        if (!existingQ) {
          const { data: maxRows } = await admin
            .from('waiting_list_entries')
            .select('queue_number')
            .eq('queue_date', appt.appointment_date)
            .order('queue_number', { ascending: false })
            .limit(1);
          const nextQueue = ((maxRows?.[0]?.queue_number as number | undefined) ?? 0) + 1;
          await admin.from('waiting_list_entries').insert({
            appointment_id: appt.id,
            patient_id: appt.patient_id,
            doctor_id: appt.doctor_id,
            queue_number: nextQueue,
            queue_date: appt.appointment_date,
            priority: d.priority ?? 'normal',
            status: 'waiting',
          });
        }
      } else if (d.status === 'in_consultation') {
        await admin
          .from('waiting_list_entries')
          .update({ status: 'in_consultation', called_at: new Date().toISOString() })
          .eq('appointment_id', appt.id);
      } else if (d.status === 'completed') {
        await admin
          .from('waiting_list_entries')
          .update({ status: 'done', completed_at: new Date().toISOString() })
          .eq('appointment_id', appt.id);
      } else if (d.status === 'no_show') {
        await admin.from('waiting_list_entries').update({ status: 'left' }).eq('appointment_id', appt.id);
      }
    }

    await recordAuditLog({
      user: auth.user,
      action: 'APPOINTMENT_UPDATED',
      entityType: 'appointment',
      entityId: appt.id,
      summary: `Updated ${appt.reference_code}: status=${d.status ?? appt.status}${
        d.newDate ? ` moved=${d.newDate} ${d.newStartTime}` : ''
      }`,
    });

    return jsonNoStore({ ok: true });
  } catch (err) {
    return handleApiError(err, 'Unable to update appointment');
  }
}
