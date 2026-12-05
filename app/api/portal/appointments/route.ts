import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, withTransaction } from '@/lib/db/connection';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { getCairoTodayIso, getDoctorAvailableSlots } from '@/lib/domain/booking';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'appointments:read')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const fromDate = req.nextUrl.searchParams.get('from') || getCairoTodayIso();
  const toDate = req.nextUrl.searchParams.get('to') || fromDate;
  const doctorId = req.nextUrl.searchParams.get('doctorId');

  let sql = `
    SELECT a.*,
           p.patient_number, p.full_name as patient_name, p.phone as patient_phone, p.is_international,
           d.display_name_en as doctor_en, d.display_name_ar as doctor_ar,
           s.name_en as specialty_en, s.name_ar as specialty_ar,
           w.id as waiting_id, w.queue_number, w.priority as queue_priority, w.status as queue_status, w.arrived_at
    FROM appointments a
    JOIN patients p ON p.id = a.patient_id
    JOIN doctors d ON d.id = a.doctor_id
    JOIN specialties s ON s.id = a.specialty_id
    LEFT JOIN waiting_list_entries w ON w.appointment_id = a.id
    WHERE a.appointment_date >= ? AND a.appointment_date <= ?
  `;
  const params: Array<string | number> = [fromDate, toDate];

  if (user!.role_code === 'doctor' && user!.doctor_id) {
    sql += ' AND a.doctor_id = ?';
    params.push(user!.doctor_id);
  } else if (doctorId) {
    sql += ' AND a.doctor_id = ?';
    params.push(Number(doctorId));
  }

  sql += ' ORDER BY a.appointment_date ASC, a.start_time ASC';
  const appointments = db.prepare(sql).all(...params);
  return NextResponse.json({ appointments, fromDate, toDate });
}

const ReceptionCreateApptSchema = z.object({
  patientId: z.number().int().positive(),
  doctorId: z.number().int().positive(),
  specialtyId: z.number().int().positive(),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  source: z.enum(['reception', 'international_desk', 'phone']).default('reception'),
  reasonForVisit: z.string().max(400).optional(),
});

export async function POST(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'appointments:write')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const parsed = ReceptionCreateApptSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid appointment payload', issues: parsed.error.issues }, { status: 400 });
  }

  const d = parsed.data;
  try {
    const created = withTransaction(db, () => {
      const slots = getDoctorAvailableSlots(db, d.doctorId, d.appointmentDate);
      const slot = slots.find((s) => s.startTime === d.startTime);
      if (!slot || !slot.available) {
        return { error: 'Requested slot is not available (booked, past, or doctor on leave).' as const };
      }

      const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
      const seq = (db.prepare('SELECT COUNT(*) as cnt FROM appointments').get() as { cnt: number }).cnt + 1;
      const referenceCode = `PRM-${d.appointmentDate.slice(0, 4)}-${String(seq).padStart(4, '0')}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;

      const res = db
        .prepare(
          `INSERT INTO appointments (reference_code, branch_id, patient_id, doctor_id, specialty_id, appointment_date, start_time, end_time, status, source, reason_for_visit, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`
        )
        .run(
          referenceCode,
          branch.id,
          d.patientId,
          d.doctorId,
          d.specialtyId,
          d.appointmentDate,
          slot.startTime,
          slot.endTime,
          d.source,
          d.reasonForVisit?.trim() || null,
          user!.id
        );

      const appointmentId = Number(res.lastInsertRowid);
      recordAuditLog(db, {
        user,
        action: 'APPOINTMENT_CREATED_RECEPTION',
        entityType: 'appointment',
        entityId: appointmentId,
        summary: `Booked ${referenceCode} for patient #${d.patientId} on ${d.appointmentDate} ${slot.startTime}`,
      });

      return { appointmentId, referenceCode };
    });

    if ('error' in created) {
      return NextResponse.json({ error: created.error }, { status: 409 });
    }
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to book slot' },
      { status: 409 }
    );
  }
}

const UpdateApptSchema = z.object({
  appointmentId: z.number().int().positive(),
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
  priority: z.enum(['normal', 'urgent', 'priority']).optional(),
  newDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  newStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  cancellationReason: z.string().max(300).optional(),
});

export async function PATCH(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'appointments:write')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const parsed = UpdateApptSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid update payload' }, { status: 400 });

  const d = parsed.data;
  const out = withTransaction(db, () => {
    const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(d.appointmentId) as
      | {
          id: number;
          reference_code: string;
          doctor_id: number;
          appointment_date: string;
          status: string;
        }
      | undefined;

    if (!appt) return { status: 404 as const, error: 'Appointment not found' };

    if (d.newDate && d.newStartTime) {
      const slots = getDoctorAvailableSlots(db, appt.doctor_id, d.newDate);
      const slot = slots.find((s) => s.startTime === d.newStartTime);
      if (!slot || !slot.available) {
        return { status: 409 as const, error: 'New slot is not available' };
      }
      db.prepare(
        `UPDATE appointments SET appointment_date = ?, start_time = ?, end_time = ?, status = 'confirmed', updated_at = datetime('now') WHERE id = ?`
      ).run(d.newDate, slot.startTime, slot.endTime, appt.id);
    }

    if (d.status) {
      db.prepare(
        `UPDATE appointments
         SET status = ?,
             cancellation_reason = COALESCE(?, cancellation_reason),
             checked_in_at = CASE WHEN ? IN ('checked_in', 'waiting') AND checked_in_at IS NULL THEN datetime('now') ELSE checked_in_at END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(d.status, d.cancellationReason ?? null, d.status, appt.id);

      if (d.status === 'checked_in' || d.status === 'waiting') {
        const existingQueue = db
          .prepare('SELECT id FROM waiting_list_entries WHERE appointment_id = ?')
          .get(appt.id);
        if (!existingQueue) {
          const maxQ = (
            db
              .prepare(
                `SELECT COALESCE(MAX(w.queue_number), 0) as max_q
                 FROM waiting_list_entries w
                 JOIN appointments a ON a.id = w.appointment_id
                 WHERE a.appointment_date = ?`
              )
              .get(appt.appointment_date) as { max_q: number }
          ).max_q;
          db.prepare(
            `INSERT INTO waiting_list_entries (appointment_id, queue_number, priority, status)
             VALUES (?, ?, ?, 'waiting')`
          ).run(appt.id, maxQ + 1, d.priority ?? 'normal');
        }
      } else if (d.status === 'in_consultation') {
        db.prepare(
          `UPDATE waiting_list_entries SET status = 'in_room', called_at = COALESCE(called_at, datetime('now')) WHERE appointment_id = ?`
        ).run(appt.id);
      } else if (d.status === 'completed') {
        db.prepare(`UPDATE waiting_list_entries SET status = 'done' WHERE appointment_id = ?`).run(appt.id);
      } else if (d.status === 'cancelled' || d.status === 'no_show') {
        db.prepare(`UPDATE waiting_list_entries SET status = 'left' WHERE appointment_id = ?`).run(appt.id);
      }
    }

    recordAuditLog(db, {
      user,
      action: 'APPOINTMENT_UPDATED',
      entityType: 'appointment',
      entityId: appt.id,
      summary: `Updated ${appt.reference_code}: status=${d.status ?? appt.status}${d.newDate ? ` moved=${d.newDate} ${d.newStartTime}` : ''}`,
    });

    return { status: 200 as const, ok: true };
  });

  if ('error' in out) return NextResponse.json({ error: out.error }, { status: out.status });
  return NextResponse.json({ ok: true });
}
