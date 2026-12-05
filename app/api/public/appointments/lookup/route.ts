import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, withTransaction } from '@/lib/db/connection';
import {
  canPatientCancelOnline,
  getDoctorAvailableSlots,
  normalizePhoneNumber,
} from '@/lib/domain/booking';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const ref = req.nextUrl.searchParams.get('ref')?.trim();
  const phone = req.nextUrl.searchParams.get('phone')?.trim();
  if (!ref || !phone) {
    return NextResponse.json({ error: 'Reference code and phone number are required.' }, { status: 400 });
  }

  const db = getDb();
  const normPhone = normalizePhoneNumber(phone);
  const appt = db
    .prepare(
      `SELECT a.id, a.reference_code, a.appointment_date, a.start_time, a.end_time, a.status, a.reason_for_visit,
              a.doctor_id, a.specialty_id,
              p.full_name as patient_name, p.phone_normalized,
              d.display_name_en as doctor_en, d.display_name_ar as doctor_ar,
              s.name_en as specialty_en, s.name_ar as specialty_ar
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN specialties s ON s.id = a.specialty_id
       WHERE UPPER(a.reference_code) = UPPER(?)`
    )
    .get(ref) as
    | {
        id: number;
        reference_code: string;
        appointment_date: string;
        start_time: string;
        end_time: string;
        status: string;
        reason_for_visit: string | null;
        doctor_id: number;
        specialty_id: number;
        patient_name: string;
        phone_normalized: string;
        doctor_en: string;
        doctor_ar: string;
        specialty_en: string;
        specialty_ar: string;
      }
    | undefined;

  if (!appt || appt.phone_normalized !== normPhone) {
    return NextResponse.json({ error: 'No matching appointment found.' }, { status: 404 });
  }

  return NextResponse.json({
    referenceCode: appt.reference_code,
    appointmentDate: appt.appointment_date,
    startTime: appt.start_time,
    endTime: appt.end_time,
    status: appt.status,
    doctorId: appt.doctor_id,
    specialtyId: appt.specialty_id,
    patientName: appt.patient_name,
    doctorEn: appt.doctor_en,
    doctorAr: appt.doctor_ar,
    specialtyEn: appt.specialty_en,
    specialtyAr: appt.specialty_ar,
    reasonForVisit: appt.reason_for_visit,
  });
}

const UpdateLookupSchema = z.object({
  referenceCode: z.string().min(4),
  phone: z.string().min(6),
  action: z.enum(['cancel', 'reschedule']),
  cancellationReason: z.string().max(300).optional(),
  newDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  newStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});

export async function PATCH(req: NextRequest) {
  const parsed = UpdateLookupSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const db = getDb();
  const data = parsed.data;
  const normPhone = normalizePhoneNumber(data.phone);

  const settingRow = db
    .prepare("SELECT value FROM clinic_settings WHERE key = 'cancellation_notice_hours'")
    .get() as { value: string } | undefined;
  const minNoticeHours = Number(settingRow?.value ?? '12') || 12;

  const outcome = withTransaction(db, () => {
    const appt = db
      .prepare(
        `SELECT a.*, p.phone_normalized
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         WHERE UPPER(a.reference_code) = UPPER(?)`
      )
      .get(data.referenceCode.trim()) as
      | {
          id: number;
          reference_code: string;
          doctor_id: number;
          appointment_date: string;
          start_time: string;
          status: string;
          phone_normalized: string;
        }
      | undefined;

    if (!appt || appt.phone_normalized !== normPhone) {
      return { status: 404 as const, error: 'Appointment not found.' };
    }

    if (['cancelled', 'completed', 'no_show'].includes(appt.status)) {
      return { status: 400 as const, error: `Appointment cannot be modified when status is ${appt.status}.` };
    }

    const policyCheck = canPatientCancelOnline(appt.appointment_date, appt.start_time, minNoticeHours);
    if (!policyCheck.allowed) {
      return {
        status: 400 as const,
        error: `Online changes require at least ${minNoticeHours} hours notice. Please call clinic reception.`,
      };
    }

    if (data.action === 'cancel') {
      db.prepare(
        `UPDATE appointments SET status = 'cancelled', cancellation_reason = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(data.cancellationReason?.trim() || 'Cancelled online by patient', appt.id);

      recordAuditLog(db, {
        userEmail: data.phone,
        userRole: 'patient_lookup',
        action: 'APPOINTMENT_CANCELLED_ONLINE',
        entityType: 'appointment',
        entityId: appt.id,
        summary: `Appointment ${appt.reference_code} cancelled online.`,
      });
      return { status: 200 as const, result: { referenceCode: appt.reference_code, status: 'cancelled' } };
    }

    if (!data.newDate || !data.newStartTime) {
      return { status: 400 as const, error: 'newDate and newStartTime are required to reschedule.' };
    }

    const slots = getDoctorAvailableSlots(db, appt.doctor_id, data.newDate);
    const chosen = slots.find((s) => s.startTime === data.newStartTime);
    if (!chosen || !chosen.available) {
      return { status: 409 as const, error: 'Requested new time slot is unavailable.' };
    }

    db.prepare(
      `UPDATE appointments
       SET appointment_date = ?, start_time = ?, end_time = ?, status = 'confirmed', updated_at = datetime('now')
       WHERE id = ?`
    ).run(data.newDate, chosen.startTime, chosen.endTime, appt.id);

    recordAuditLog(db, {
      userEmail: data.phone,
      userRole: 'patient_lookup',
      action: 'APPOINTMENT_RESCHEDULED_ONLINE',
      entityType: 'appointment',
      entityId: appt.id,
      summary: `Appointment ${appt.reference_code} moved to ${data.newDate} ${chosen.startTime}.`,
    });

    return {
      status: 200 as const,
      result: {
        referenceCode: appt.reference_code,
        appointmentDate: data.newDate,
        startTime: chosen.startTime,
        endTime: chosen.endTime,
        status: 'confirmed',
      },
    };
  });

  if ('error' in outcome) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }
  return NextResponse.json(outcome.result);
}
