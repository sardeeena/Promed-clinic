import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, withTransaction } from '@/lib/db/connection';
import {
  getDoctorAvailableSlots,
  normalizePhoneNumber,
} from '@/lib/domain/booking';
import { checkRateLimit } from '@/lib/auth/crypto';
import { recordAuditLog } from '@/lib/audit';
import { dispatchNotification, renderNotificationTemplate } from '@/lib/notifications';

const PublicBookingSchema = z.object({
  specialtyId: z.number().int().positive(),
  doctorId: z.number().int().positive(),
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
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`book:${ip}`, 15, 60_000)) {
    return NextResponse.json({ error: 'Too many booking attempts. Please wait a minute.' }, { status: 429 });
  }

  const parsed = PublicBookingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid booking input', issues: parsed.error.issues }, { status: 400 });
  }

  const data = parsed.data;
  const db = getDb();

  try {
    const booked = withTransaction(db, () => {
      const doctor = db
        .prepare(
          `SELECT d.id, d.branch_id, d.specialty_id, d.display_name_en, d.display_name_ar,
                  s.name_en as specialty_en, s.name_ar as specialty_ar
           FROM doctors d
           JOIN specialties s ON s.id = d.specialty_id
           WHERE d.id = ? AND d.specialty_id = ? AND d.is_active = 1`
        )
        .get(data.doctorId, data.specialtyId) as
        | {
            id: number;
            branch_id: number;
            specialty_id: number;
            display_name_en: string;
            display_name_ar: string;
            specialty_en: string;
            specialty_ar: string;
          }
        | undefined;

      if (!doctor) {
        return { status: 404 as const, error: 'Selected doctor or specialty is unavailable.' };
      }

      const slots = getDoctorAvailableSlots(db, doctor.id, data.appointmentDate);
      const matchingSlot = slots.find((s) => s.startTime === data.startTime);
      if (!matchingSlot || !matchingSlot.available) {
        return { status: 409 as const, error: 'Selected time slot is no longer available.' };
      }

      const normPhone = normalizePhoneNumber(data.phone);
      let patient = db
        .prepare('SELECT id, patient_number FROM patients WHERE phone_normalized = ? LIMIT 1')
        .get(normPhone) as { id: number; patient_number: string } | undefined;

      if (!patient) {
        const count = (db.prepare('SELECT COUNT(*) as cnt FROM patients').get() as { cnt: number }).cnt + 1;
        const patientNumber = `PRM-P-${String(count).padStart(5, '0')}`;
        const patRes = db
          .prepare(
            `INSERT INTO patients (patient_number, branch_id, full_name, phone, phone_normalized, email, preferred_language, is_international)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            patientNumber,
            doctor.branch_id,
            data.patientName.trim(),
            data.phone.trim(),
            normPhone,
            data.email?.trim() || null,
            data.preferredLanguage,
            data.isInternational ? 1 : 0
          );
        const patientId = Number(patRes.lastInsertRowid);
        db.prepare('INSERT INTO patient_medical_history (patient_id) VALUES (?)').run(patientId);
        db.prepare(
          `INSERT INTO consent_records (patient_id, consent_type, granted, language)
           VALUES (?, 'privacy_policy', 1, ?)`
        ).run(patientId, data.preferredLanguage);
        patient = { id: patientId, patient_number: patientNumber };
      }

      const year = data.appointmentDate.slice(0, 4);
      const randSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const seq = (db.prepare('SELECT COUNT(*) as cnt FROM appointments').get() as { cnt: number }).cnt + 1;
      const referenceCode = `PRM-${year}-${String(seq).padStart(4, '0')}-${randSuffix}`;

      const apptRes = db
        .prepare(
          `INSERT INTO appointments (reference_code, branch_id, patient_id, doctor_id, specialty_id, appointment_date, start_time, end_time, status, source, reason_for_visit)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 'online', ?)`
        )
        .run(
          referenceCode,
          doctor.branch_id,
          patient.id,
          doctor.id,
          doctor.specialty_id,
          data.appointmentDate,
          matchingSlot.startTime,
          matchingSlot.endTime,
          data.reasonForVisit?.trim() || null
        );
      const appointmentId = Number(apptRes.lastInsertRowid);

      recordAuditLog(db, {
        userEmail: data.email?.trim() || data.phone.trim(),
        userRole: 'public_booking',
        action: 'APPOINTMENT_BOOKED_ONLINE',
        entityType: 'appointment',
        entityId: appointmentId,
        summary: `Online appointment ${referenceCode} booked for ${data.appointmentDate} ${matchingSlot.startTime}`,
        ipAddress: ip,
      });

      return {
        status: 201 as const,
        appointmentId,
        referenceCode,
        patientId: patient.id,
        patientNumber: patient.patient_number,
        doctor,
        slot: matchingSlot,
      };
    });

    if ('error' in booked) {
      return NextResponse.json({ error: booked.error }, { status: booked.status });
    }

    const tpl = db
      .prepare("SELECT body_en, body_ar, subject_en, subject_ar FROM notification_templates WHERE code = 'APPT_CONFIRMATION'")
      .get() as { body_en: string; body_ar: string; subject_en: string; subject_ar: string } | undefined;

    if (tpl) {
      const lang = data.preferredLanguage;
      const body = renderNotificationTemplate(lang === 'ar' ? tpl.body_ar : tpl.body_en, {
        patient_name: data.patientName.trim(),
        specialty: lang === 'ar' ? booked.doctor.specialty_ar : booked.doctor.specialty_en,
        date: data.appointmentDate,
        time: booked.slot.startTime,
        reference: booked.referenceCode,
      });
      await dispatchNotification(db, {
        patientId: booked.patientId,
        appointmentId: booked.appointmentId,
        templateCode: 'APPT_CONFIRMATION',
        channel: data.email?.trim() ? 'email' : 'whatsapp',
        recipient: data.email?.trim() || data.phone.trim(),
        language: lang,
        subject: lang === 'ar' ? tpl.subject_ar : tpl.subject_en,
        messageBody: body,
      });
    }

    return NextResponse.json(
      {
        referenceCode: booked.referenceCode,
        patientNumber: booked.patientNumber,
        appointmentDate: data.appointmentDate,
        startTime: booked.slot.startTime,
        endTime: booked.slot.endTime,
        status: 'confirmed',
        doctorNameEn: booked.doctor.display_name_en,
        doctorNameAr: booked.doctor.display_name_ar,
        specialtyEn: booked.doctor.specialty_en,
        specialtyAr: booked.doctor.specialty_ar,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Booking failed';
    if (message.includes('UNIQUE')) {
      return NextResponse.json({ error: 'Slot was just reserved by another patient.' }, { status: 409 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
