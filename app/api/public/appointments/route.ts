import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { ensureBaselineCatalogSeeded } from '@/lib/supabase/bootstrap-catalog';
import { hasSupabaseServerConfig } from '@/lib/supabase/config';
import { createSupabaseAnonClient } from '@/lib/supabase/server';
import { getDoctorAvailableSlots, normalizePhoneNumber } from '@/lib/domain/booking';
import { createPreviewAppointment } from '@/lib/preview-booking-store';
import { consumeRateLimit, getClientIp, handleApiError, jsonNoStore } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';
import { dispatchNotification, renderNotificationTemplate } from '@/lib/notifications';
import { hashLookupPhone } from '@/lib/domain/public-lookup';

const PublicBookingSchema = z.object({
  specialtyId: z.string().uuid(),
  doctorId: z.string().uuid(),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  patientName: z.string().min(2).max(140),
  phone: z.string().min(7).max(30),
  email: z.string().email().max(180).optional().or(z.literal('')),
  reasonForVisit: z.string().max(400).optional(),
  preferredLanguage: z.enum(['ar', 'en']).default('ar'),
  isInternational: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const parsed = PublicBookingSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore(
        { error: 'Invalid booking input', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const normPhone = normalizePhoneNumber(data.phone);
    if (!normPhone || normPhone.length < 7) {
      return jsonNoStore({ error: 'Enter a valid phone number.' }, { status: 400 });
    }

    if (!hasSupabaseServerConfig()) {
      const created = createPreviewAppointment({
        specialtyId: data.specialtyId,
        doctorId: data.doctorId,
        appointmentDate: data.appointmentDate,
        startTime: data.startTime,
        patientName: data.patientName,
        phoneNormalized: normPhone,
      });
      if (!created.ok) {
        return jsonNoStore({ error: created.error }, { status: created.status });
      }
      return jsonNoStore(
        {
          referenceCode: created.record.referenceCode,
          patientNumber: '',
          appointmentDate: created.record.appointmentDate,
          startTime: created.record.startTime,
          endTime: created.record.endTime,
          status: 'confirmed',
          doctorNameEn: created.record.doctorEn,
          doctorNameAr: created.record.doctorAr,
          specialtyEn: created.record.specialtyEn,
          specialtyAr: created.record.specialtyAr,
          notificationStatus: 'not_configured',
          previewMode: true,
        },
        { status: 201 }
      );
    }

    const ip = getClientIp(req);
    const allowed = await consumeRateLimit({
      key: `book:${ip}`,
      limit: 15,
      windowSeconds: 60,
    });
    if (!allowed) {
      return jsonNoStore(
        { error: 'Too many booking attempts. Please wait a minute.' },
        { status: 429 }
      );
    }

    await ensureBaselineCatalogSeeded();

    const anon = createSupabaseAnonClient();
    const admin = getSupabaseAdminClient();

    let { data: doctor } = await anon
      .from('doctors')
      .select('id, branch_id, specialty_id, display_name_en, display_name_ar, is_active')
      .eq('id', data.doctorId)
      .eq('specialty_id', data.specialtyId)
      .eq('is_active', true)
      .maybeSingle();

    if (!doctor) {
      await ensureBaselineCatalogSeeded({ forceCheck: true });
      ({ data: doctor } = await anon
        .from('doctors')
        .select('id, branch_id, specialty_id, display_name_en, display_name_ar, is_active')
        .eq('id', data.doctorId)
        .eq('specialty_id', data.specialtyId)
        .eq('is_active', true)
        .maybeSingle());
    }

    if (!doctor) {
      return jsonNoStore(
        { error: 'Selected doctor or specialty is unavailable.' },
        { status: 404 }
      );
    }

    const { data: specRow } = await anon
      .from('specialties')
      .select('name_en, name_ar')
      .eq('id', doctor.specialty_id)
      .maybeSingle();

    const slots = await getDoctorAvailableSlots(admin, doctor.id, data.appointmentDate);
    const matchingSlot = slots.find((s) => s.startTime === data.startTime);
    if (!matchingSlot || !matchingSlot.available) {
      return jsonNoStore(
        { error: 'Selected time slot is no longer available.' },
        { status: 409 }
      );
    }

    const phoneAllowed = await consumeRateLimit({
      key: `book_phone:${hashLookupPhone(normPhone)}`,
      limit: 5,
      windowSeconds: 60,
    });
    if (!phoneAllowed) {
      return jsonNoStore({ error: 'Too many booking attempts for this phone number. Please wait a minute.' }, { status: 429 });
    }
    const cleanEmail = data.email?.trim().toLowerCase() || null;

    const { data: rpcResult, error: rpcErr } = await admin.rpc('book_public_appointment_atomic', {
      p_branch_id: doctor.branch_id,
      p_doctor_id: doctor.id,
      p_specialty_id: doctor.specialty_id,
      p_appointment_date: data.appointmentDate,
      p_start_time: matchingSlot.startTime,
      p_end_time: matchingSlot.endTime,
      p_patient_name: data.patientName.trim(),
      p_phone: data.phone.trim(),
      p_phone_normalized: normPhone,
      p_email: cleanEmail,
      p_preferred_language: data.preferredLanguage,
      p_reason_for_visit: data.reasonForVisit?.trim() || null,
      p_is_international: Boolean(data.isInternational),
    });

    if (rpcErr || !rpcResult) {
      const msg = rpcErr?.message || 'Unable to book slot';
      if (msg.toLowerCase().includes('unique') || msg.toLowerCase().includes('duplicate')) {
        return jsonNoStore(
          { error: 'Slot was just reserved by another patient.' },
          { status: 409 }
        );
      }
      console.error('Public booking transaction failed.');
      return jsonNoStore({ error: 'Unable to complete this booking. Please try again or contact clinic reception.' }, { status: 503 });
    }

    const booked = rpcResult as {
      appointmentId: string;
      referenceCode: string;
      patientId: string;
      status: string;
    };

    const { data: patRow } = await admin
      .from('patients')
      .select('patient_number')
      .eq('id', booked.patientId)
      .maybeSingle();

    const spec = specRow ?? { name_en: '', name_ar: '' };

    await recordAuditLog({
      userEmail: cleanEmail || data.phone.trim(),
      userRole: 'public_booking',
      action: 'APPOINTMENT_BOOKED_ONLINE',
      entityType: 'appointment',
      entityId: booked.appointmentId,
      summary: `Online appointment ${booked.referenceCode} booked for ${data.appointmentDate} ${matchingSlot.startTime}`,
      ipAddress: ip,
    });

    const { data: tpl } = await admin
      .from('notification_templates')
      .select('body_en, body_ar, subject_en, subject_ar, whatsapp_template_name')
      .eq('code', 'APPT_CONFIRMATION')
      .maybeSingle();

    let notificationStatus: 'sent' | 'failed' | 'not_configured' | 'unknown' | 'not_attempted' = 'not_attempted';
    if (tpl) {
      const lang = data.preferredLanguage;
      const body = renderNotificationTemplate(lang === 'ar' ? tpl.body_ar : tpl.body_en, {
        patient_name: data.patientName.trim(),
        specialty: lang === 'ar' ? spec.name_ar : spec.name_en,
        date: data.appointmentDate,
        time: matchingSlot.startTime,
        reference: booked.referenceCode,
      });
      try {
        const dispatched = await dispatchNotification({
          patientId: booked.patientId,
          appointmentId: booked.appointmentId,
          templateCode: 'APPT_CONFIRMATION',
          channel: cleanEmail ? 'email' : 'whatsapp',
          recipient: cleanEmail || data.phone.trim(),
          language: lang,
          subject: lang === 'ar' ? tpl.subject_ar : tpl.subject_en,
          messageBody: body,
          whatsappTemplateName: tpl.whatsapp_template_name,
        });
        notificationStatus = dispatched.deliveryStatus;
      } catch {
        // The appointment transaction has committed. Do not return a booking failure
        // because a post-commit notification log could not be persisted; that would
        // encourage duplicate bookings on client retry.
        notificationStatus = 'unknown';
        console.error('Appointment committed but notification outcome could not be confirmed:', booked.appointmentId);
      }
    }

    return jsonNoStore(
      {
        referenceCode: booked.referenceCode,
        patientNumber: patRow?.patient_number || '',
        appointmentDate: data.appointmentDate,
        startTime: matchingSlot.startTime,
        endTime: matchingSlot.endTime,
        status: 'confirmed',
        doctorNameEn: doctor.display_name_en,
        doctorNameAr: doctor.display_name_ar,
        specialtyEn: spec.name_en,
        specialtyAr: spec.name_ar,
        notificationStatus,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err, 'Booking failed');
  }
}
