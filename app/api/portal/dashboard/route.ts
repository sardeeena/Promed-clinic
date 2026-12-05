import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db/connection';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { getCairoTodayIso, getDayOfWeekFromIsoDate } from '@/lib/domain/booking';

export async function GET(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'dashboard:view')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const today = getCairoTodayIso();
  const dow = getDayOfWeekFromIsoDate(today);

  const apptCounts = db
    .prepare(
      `SELECT
         COUNT(*) as total_today,
         SUM(CASE WHEN status IN ('checked_in', 'waiting') THEN 1 ELSE 0 END) as waiting_count,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_today,
         SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled_today
       FROM appointments
       WHERE appointment_date = ?`
    )
    .get(today) as {
    total_today: number;
    waiting_count: number | null;
    completed_today: number | null;
    cancelled_today: number | null;
  };

  const upcomingCount = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM appointments
         WHERE appointment_date > ? AND status IN ('requested', 'confirmed')`
      )
      .get(today) as { cnt: number }
  ).cnt;

  const newPatientsToday = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM patients WHERE date(created_at) = date('now')`)
      .get() as { cnt: number }
  ).cnt;

  const totalPatients = (db.prepare('SELECT COUNT(*) as cnt FROM patients').get() as { cnt: number }).cnt;

  const availableDoctorsToday = db
    .prepare(
      `SELECT d.id, d.display_name_en, d.display_name_ar, s.name_en as specialty_en, s.name_ar as specialty_ar,
              ds.start_time, ds.end_time,
              EXISTS(SELECT 1 FROM doctor_leaves dl WHERE dl.doctor_id = d.id AND dl.start_date <= ? AND dl.end_date >= ?) as on_leave
       FROM doctors d
       JOIN specialties s ON s.id = d.specialty_id
       JOIN doctor_schedules ds ON ds.doctor_id = d.id AND ds.day_of_week = ? AND ds.is_active = 1
       WHERE d.is_active = 1`
    )
    .all(today, today, dow);

  let dailyRevenuePiastres = 0;
  let outstandingBalancePiastres = 0;
  if (hasPermission(user, 'billing:read')) {
    dailyRevenuePiastres =
      (
        db
          .prepare(
            `SELECT COALESCE(SUM(amount_piastres), 0) as total
             FROM payments WHERE date(paid_at) = ? AND currency = 'EGP'`
          )
          .get(today) as { total: number }
      ).total ?? 0;

    outstandingBalancePiastres =
      (
        db
          .prepare(
            `SELECT COALESCE(SUM(MAX(0, total_piastres - (paid_piastres - refunded_piastres))), 0) as total
             FROM invoices WHERE status IN ('issued', 'partially_paid') AND currency = 'EGP'`
          )
          .get() as { total: number }
      ).total ?? 0;
  }

  let pendingClaimsCount = 0;
  let newInternationalEnquiries = 0;
  if (hasPermission(user, 'insurance:read') || hasPermission(user, 'international:manage')) {
    pendingClaimsCount = (
      db
        .prepare(
          `SELECT COUNT(*) as cnt FROM claims
           WHERE status IN ('draft', 'awaiting_verification', 'awaiting_authorisation', 'ready_for_submission', 'submitted', 'pending')`
        )
        .get() as { cnt: number }
    ).cnt;
    newInternationalEnquiries = (
      db
        .prepare(`SELECT COUNT(*) as cnt FROM international_enquiries WHERE status IN ('new', 'collecting_docs', 'eligibility_pending')`)
        .get() as { cnt: number }
    ).cnt;
  }

  const pendingConfirmSettingsCount = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM clinic_settings WHERE verification_status = 'pending_confirmation'`)
      .get() as { cnt: number }
  ).cnt;

  const unreviewedLabsCount = hasPermission(user, 'emr:read')
    ? (
        db
          .prepare(`SELECT COUNT(*) as cnt FROM lab_orders WHERE status = 'result_ready'`)
          .get() as { cnt: number }
      ).cnt
    : 0;

  const todayAppointments = db
    .prepare(
      `SELECT a.id, a.reference_code, a.appointment_date, a.start_time, a.end_time, a.status,
              p.id as patient_id, p.patient_number, p.full_name as patient_name, p.phone as patient_phone,
              d.display_name_en as doctor_en, d.display_name_ar as doctor_ar,
              s.name_en as specialty_en, s.name_ar as specialty_ar,
              w.queue_number, w.priority as queue_priority, w.status as queue_status
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN specialties s ON s.id = a.specialty_id
       LEFT JOIN waiting_list_entries w ON w.appointment_id = a.id
       WHERE a.appointment_date = ?
       ORDER BY a.start_time ASC`
    )
    .all(today);

  return NextResponse.json({
    today,
    kpis: {
      todayAppointments: apptCounts.total_today ?? 0,
      upcomingAppointments: upcomingCount,
      waitingPatients: apptCounts.waiting_count ?? 0,
      completedConsultations: apptCounts.completed_today ?? 0,
      cancelledAppointments: apptCounts.cancelled_today ?? 0,
      newPatientsToday,
      totalPatients,
      dailyRevenuePiastres,
      outstandingBalancePiastres,
      pendingClaimsCount,
      newInternationalEnquiries,
    },
    alerts: {
      pendingConfirmSettingsCount,
      unreviewedLabsCount,
      newInternationalEnquiries,
    },
    availableDoctorsToday,
    todayAppointments,
  });
}
