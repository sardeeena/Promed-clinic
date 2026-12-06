import { NextRequest } from 'next/server';
import { z } from 'zod';
import { hashLookupPhone, normalizePublicAppointmentReference } from '@/lib/domain/public-lookup';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { hasSupabaseServerConfig } from '@/lib/supabase/config';
import {
  canPatientCancelOnline,
  getDoctorAvailableSlots,
  normalizePhoneNumber,
} from '@/lib/domain/booking';
import {
  lookupPreviewAppointment,
  updatePreviewAppointment,
} from '@/lib/preview-booking-store';
import { consumeRateLimit, getClientIp, handleApiError, jsonNoStore } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  try {
    const refInput = req.nextUrl.searchParams.get('ref') || '';
    const ref = normalizePublicAppointmentReference(refInput);
    const phone = req.nextUrl.searchParams.get('phone')?.trim();
    if (!ref || !phone) {
      return jsonNoStore(
        { error: 'Reference code and phone number are required.' },
        { status: 400 }
      );
    }

    const normPhone = normalizePhoneNumber(phone);
    if (!normPhone || normPhone.length < 7) {
      return jsonNoStore({ error: 'Enter a valid phone number.' }, { status: 400 });
    }

    if (!hasSupabaseServerConfig()) {
      const appt = lookupPreviewAppointment(ref, normPhone);
      if (!appt) {
        return jsonNoStore({ error: 'No matching appointment found.' }, { status: 404 });
      }
      return jsonNoStore({
        referenceCode: appt.referenceCode,
        appointmentDate: appt.appointmentDate,
        startTime: appt.startTime,
        endTime: appt.endTime,
        status: appt.status,
        doctorId: appt.doctorId,
        doctorEn: appt.doctorEn,
        doctorAr: appt.doctorAr,
        specialtyEn: appt.specialtyEn,
        specialtyAr: appt.specialtyAr,
        previewMode: true,
      });
    }

    const ip = getClientIp(req);
    const allowed = await consumeRateLimit({
      key: `lookup_get:${ip}`,
      limit: 20,
      windowSeconds: 60,
    });
    if (!allowed) {
      return jsonNoStore({ error: 'Too many requests' }, { status: 429 });
    }

    const phoneAllowed = await consumeRateLimit({
      key: `lookup_phone:${hashLookupPhone(normPhone)}`,
      limit: 6,
      windowSeconds: 60,
    });
    if (!phoneAllowed) return jsonNoStore({ error: 'Too many attempts for this phone number. Please wait a minute.' }, { status: 429 });

    const admin = getSupabaseAdminClient();
    const { data: appt } = await admin
      .from('appointments')
      .select(
        'id, reference_code, appointment_date, start_time, end_time, status, doctor_id, patients!inner(phone_normalized), doctors!inner(display_name_en, display_name_ar), specialties!inner(name_en, name_ar)'
      )
      .eq('reference_code', ref)
      .maybeSingle();

    const pat = appt?.patients as unknown as { phone_normalized: string } | undefined;
    if (!appt || !pat || pat.phone_normalized !== normPhone) {
      return jsonNoStore({ error: 'No matching appointment found.' }, { status: 404 });
    }

    const doc = appt.doctors as unknown as { display_name_en: string; display_name_ar: string };
    const spec = appt.specialties as unknown as { name_en: string; name_ar: string };

    return jsonNoStore({
      referenceCode: appt.reference_code,
      appointmentDate: appt.appointment_date,
      startTime: String(appt.start_time).slice(0, 5),
      endTime: String(appt.end_time).slice(0, 5),
      status: appt.status,
      doctorId: appt.doctor_id,
      doctorEn: doc.display_name_en,
      doctorAr: doc.display_name_ar,
      specialtyEn: spec.name_en,
      specialtyAr: spec.name_ar,
    });
  } catch (err) {
    return handleApiError(err, 'Lookup failed');
  }
}

const UpdateLookupSchema = z.object({
  referenceCode: z.string().trim().regex(/^PRM-\d{4}-\d{4,6}$/i),
  phone: z.string().trim().min(7).max(30),
  action: z.enum(['cancel', 'reschedule']),
  cancellationReason: z.string().max(300).optional(),
  newDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  newStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const parsed = UpdateLookupSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid request' }, { status: 400 });
    }

    const data = parsed.data;
    const normPhone = normalizePhoneNumber(data.phone);
    if (!normPhone || normPhone.length < 7) {
      return jsonNoStore({ error: 'Enter a valid phone number.' }, { status: 400 });
    }

    if (!hasSupabaseServerConfig()) {
      const updated = updatePreviewAppointment({
        referenceCode: data.referenceCode,
        phoneNormalized: normPhone,
        action: data.action,
        newDate: data.newDate,
        newStartTime: data.newStartTime,
      });
      if (!updated.ok) {
        return jsonNoStore({ error: updated.error }, { status: updated.status });
      }
      return jsonNoStore({ ...updated.payload, previewMode: true });
    }

    const ip = getClientIp(req);
    const allowed = await consumeRateLimit({
      key: `lookup_patch:${ip}`,
      limit: 15,
      windowSeconds: 60,
    });
    if (!allowed) {
      return jsonNoStore({ error: 'Too many requests' }, { status: 429 });
    }

    const admin = getSupabaseAdminClient();
    const phoneAllowed = await consumeRateLimit({
      key: `lookup_phone:${hashLookupPhone(normPhone)}`,
      limit: 6,
      windowSeconds: 60,
    });
    if (!phoneAllowed) return jsonNoStore({ error: 'Too many attempts for this phone number. Please wait a minute.' }, { status: 429 });

    const { data: settingRow } = await admin
      .from('system_settings')
      .select('value')
      .eq('key', 'cancellation_notice_hours')
      .maybeSingle();
    const minNoticeHours = Number(settingRow?.value ?? '12') || 12;

    const { data: appt } = await admin
      .from('appointments')
      .select('id, reference_code, doctor_id, appointment_date, start_time, status, patients!inner(phone_normalized)')
      .eq('reference_code', data.referenceCode.trim().toUpperCase())
      .maybeSingle();

    const pat = appt?.patients as unknown as { phone_normalized: string } | undefined;
    if (!appt || !pat || pat.phone_normalized !== normPhone) {
      return jsonNoStore({ error: 'Appointment not found.' }, { status: 404 });
    }

    if (['cancelled', 'completed', 'no_show', 'rescheduled'].includes(appt.status)) {
      return jsonNoStore(
        { error: `Appointment cannot be modified when status is ${appt.status}.` },
        { status: 400 }
      );
    }

    const policyCheck = canPatientCancelOnline(
      appt.appointment_date,
      String(appt.start_time).slice(0, 5),
      minNoticeHours
    );
    if (!policyCheck.allowed) {
      return jsonNoStore(
        {
          error: `Online changes require at least ${minNoticeHours} hours notice. Please call clinic reception.`,
        },
        { status: 400 }
      );
    }

    if (data.action === 'cancel') {
      const { error: cancelErr } = await admin.rpc('cancel_appointment_atomic', {
        p_appointment_id: appt.id,
        p_actor_id: null,
        p_cancelled_by_type: 'public_lookup',
        p_reason: data.cancellationReason?.trim() || 'Cancelled online by patient',
      });
      if (cancelErr) {
        console.error('Public appointment cancellation RPC failed.');
        return jsonNoStore({ error: 'Unable to cancel this appointment online. Please contact clinic reception.' }, { status: 409 });
      }

      await recordAuditLog({
        userEmail: data.phone,
        userRole: 'patient_lookup',
        action: 'APPOINTMENT_CANCELLED_ONLINE',
        entityType: 'appointment',
        entityId: appt.id,
        summary: `Appointment ${appt.reference_code} cancelled online.`,
        ipAddress: ip,
      });

      return jsonNoStore({ referenceCode: appt.reference_code, status: 'cancelled' });
    }

    if (!data.newDate || !data.newStartTime) {
      return jsonNoStore(
        { error: 'newDate and newStartTime are required to reschedule.' },
        { status: 400 }
      );
    }

    const slots = await getDoctorAvailableSlots(admin, appt.doctor_id, data.newDate);
    const chosen = slots.find((s) => s.startTime === data.newStartTime);
    if (!chosen || !chosen.available) {
      return jsonNoStore({ error: 'Requested new time slot is unavailable.' }, { status: 409 });
    }

    const { data: resched, error: reschedErr } = await admin.rpc(
      'reschedule_appointment_atomic',
      {
        p_appointment_id: appt.id,
        p_new_date: data.newDate,
        p_new_start_time: chosen.startTime,
        p_new_end_time: chosen.endTime,
        p_actor_id: null,
        p_reason: 'Rescheduled online by patient lookup',
      }
    );

    if (reschedErr || !resched) {
      console.error('Public appointment reschedule RPC failed.');
      return jsonNoStore({ error: 'Unable to reschedule this appointment. Please choose another time or contact clinic reception.' }, { status: 409 });
    }

    const out = resched as { referenceCode: string };

    await recordAuditLog({
      userEmail: data.phone,
      userRole: 'patient_lookup',
      action: 'APPOINTMENT_RESCHEDULED_ONLINE',
      entityType: 'appointment',
      entityId: appt.id,
      summary: `Appointment ${appt.reference_code} rescheduled to ${out.referenceCode} (${data.newDate} ${chosen.startTime}).`,
      ipAddress: ip,
    });

    return jsonNoStore({
      referenceCode: out.referenceCode,
      previousReferenceCode: appt.reference_code,
      appointmentDate: data.newDate,
      startTime: chosen.startTime,
      endTime: chosen.endTime,
      status: 'confirmed',
    });
  } catch (err) {
    return handleApiError(err, 'Lookup update failed');
  }
}
