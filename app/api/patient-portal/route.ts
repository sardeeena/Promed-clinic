import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db/connection';
import { authenticateRequest } from '@/lib/auth/rbac';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!user || user.role_code !== 'patient' || !user.patient_id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const patient = db
    .prepare(
      `SELECT id, patient_number, full_name, full_name_ar, date_of_birth, gender, phone, email, address, nationality, preferred_language
       FROM patients WHERE id = ?`
    )
    .get(user.patient_id);

  const appointments = db
    .prepare(
      `SELECT a.id, a.reference_code, a.appointment_date, a.start_time, a.end_time, a.status, a.reason_for_visit,
              d.display_name_en as doctor_en, d.display_name_ar as doctor_ar,
              s.name_en as specialty_en, s.name_ar as specialty_ar
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN specialties s ON s.id = a.specialty_id
       WHERE a.patient_id = ?
       ORDER BY a.appointment_date DESC, a.start_time DESC`
    )
    .all(user.patient_id);

  const prescriptions = db
    .prepare(
      `SELECT p.id, p.prescription_number, p.issued_at, p.notes, d.display_name_en as doctor_en, d.display_name_ar as doctor_ar
       FROM prescriptions p
       JOIN doctors d ON d.id = p.doctor_id
       WHERE p.patient_id = ? AND p.status = 'issued'
       ORDER BY p.issued_at DESC`
    )
    .all(user.patient_id) as Array<{
    id: number;
    prescription_number: string;
    issued_at: string;
    notes: string | null;
    doctor_en: string;
    doctor_ar: string;
  }>;

  const rxItemsStmt = db.prepare(
    'SELECT medication_name, dosage, frequency, duration, instructions FROM prescription_items WHERE prescription_id = ?'
  );
  const prescriptionsWithItems = prescriptions.map((rx) => ({
    ...rx,
    items: rxItemsStmt.all(rx.id),
  }));

  const labResults = db
    .prepare(
      `SELECT lo.id, lo.order_number, lo.test_name, lo.status, lo.ordered_at,
              lr.result_summary, lr.reference_range, lr.abnormal_flag, lr.reviewed_at, lr.attachment_id
       FROM lab_orders lo
       LEFT JOIN lab_results lr ON lr.lab_order_id = lo.id
       WHERE lo.patient_id = ?
       ORDER BY lo.ordered_at DESC`
    )
    .all(user.patient_id);

  const invoices = db
    .prepare(
      `SELECT id, invoice_number, currency, total_piastres, paid_piastres, refunded_piastres, status, issued_at
       FROM invoices WHERE patient_id = ? ORDER BY issued_at DESC`
    )
    .all(user.patient_id);

  const attachments = db
    .prepare(
      `SELECT id, category, original_filename, mime_type, size_bytes, created_at
       FROM medical_attachments WHERE patient_id = ? ORDER BY created_at DESC`
    )
    .all(user.patient_id);

  recordAuditLog(db, {
    user,
    action: 'PATIENT_PORTAL_VIEW',
    entityType: 'patient',
    entityId: user.patient_id,
    summary: 'Patient accessed own portal records.',
  });

  return NextResponse.json({
    patient,
    appointments,
    prescriptions: prescriptionsWithItems,
    labResults,
    invoices,
    attachments,
  });
}
