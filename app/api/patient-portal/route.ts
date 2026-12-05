import { NextRequest } from 'next/server';
import { authenticateRequest } from '@/lib/auth/rbac';
import { handleApiError, jsonNoStore } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth || auth.user.role_code !== 'patient' || !auth.user.patient_id) {
      return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    }

    const { supabase, user } = auth;
    const patientId = user.patient_id;

    const [
      { data: patient },
      { data: apptRows },
      { data: rxRows },
      { data: labOrderRows },
      { data: invoiceRows },
      { data: attachmentRows },
    ] = await Promise.all([
      supabase
        .from('patients')
        .select('id, patient_number, full_name, full_name_ar, date_of_birth, gender, phone, email, address, nationality, preferred_language')
        .eq('id', patientId)
        .single(),
      supabase
        .from('appointments')
        .select('id, reference_code, appointment_date, start_time, end_time, status, reason_for_visit, doctors(display_name_en, display_name_ar), specialties(name_en, name_ar)')
        .eq('patient_id', patientId)
        .order('appointment_date', { ascending: false })
        .order('start_time', { ascending: false }),
      supabase
        .from('prescriptions')
        .select('id, prescription_number, issued_at, notes, doctors(display_name_en, display_name_ar), prescription_items(medication_name, dosage, frequency, duration, instructions)')
        .eq('patient_id', patientId)
        .eq('status', 'issued')
        .order('issued_at', { ascending: false }),
      supabase
        .from('laboratory_orders')
        .select('id, order_number, test_name, status, ordered_at, laboratory_results(result_summary, reference_range, abnormal_flag, reviewed_at, attachment_id)')
        .eq('patient_id', patientId)
        .order('ordered_at', { ascending: false }),
      supabase
        .from('invoices')
        .select('id, invoice_number, currency, total_piastres, paid_piastres, refunded_piastres, status, issued_at')
        .eq('patient_id', patientId)
        .order('issued_at', { ascending: false }),
      supabase
        .from('medical_attachments')
        .select('id, category, original_filename, mime_type, size_bytes, created_at')
        .eq('patient_id', patientId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
    ]);

    const appointments = (apptRows ?? []).map((a) => {
      const doc = a.doctors as unknown as { display_name_en?: string; display_name_ar?: string } | null;
      const spec = a.specialties as unknown as { name_en?: string; name_ar?: string } | null;
      return {
        id: a.id,
        reference_code: a.reference_code,
        appointment_date: a.appointment_date,
        start_time: String(a.start_time).slice(0, 5),
        end_time: String(a.end_time).slice(0, 5),
        status: a.status,
        reason_for_visit: a.reason_for_visit,
        doctor_en: doc?.display_name_en ?? '',
        doctor_ar: doc?.display_name_ar ?? '',
        specialty_en: spec?.name_en ?? '',
        specialty_ar: spec?.name_ar ?? '',
      };
    });

    const prescriptions = (rxRows ?? []).map((rx) => {
      const doc = rx.doctors as unknown as { display_name_en?: string; display_name_ar?: string } | null;
      const items = (rx.prescription_items as unknown as Array<Record<string, unknown>>) ?? [];
      return {
        id: rx.id,
        prescription_number: rx.prescription_number,
        issued_at: rx.issued_at,
        notes: rx.notes,
        doctor_en: doc?.display_name_en ?? '',
        doctor_ar: doc?.display_name_ar ?? '',
        items,
      };
    });

    const labResults = (labOrderRows ?? []).map((lo) => {
      const results = (lo.laboratory_results as unknown as Array<{
        result_summary?: string;
        reference_range?: string | null;
        abnormal_flag?: boolean;
        reviewed_at?: string | null;
        attachment_id?: string | null;
      }>) ?? [];
      const latest = results[0] ?? null;
      return {
        id: lo.id,
        order_number: lo.order_number,
        test_name: lo.test_name,
        status: lo.status,
        ordered_at: lo.ordered_at,
        result_summary: latest?.result_summary ?? null,
        reference_range: latest?.reference_range ?? null,
        abnormal_flag: Boolean(latest?.abnormal_flag),
        reviewed_at: latest?.reviewed_at ?? null,
        attachment_id: latest?.attachment_id ?? null,
      };
    });

    await recordAuditLog({
      user,
      action: 'PATIENT_PORTAL_VIEW',
      entityType: 'patient',
      entityId: patientId,
      summary: 'Patient accessed own portal records.',
    });

    return jsonNoStore({
      patient,
      appointments,
      prescriptions,
      labResults,
      invoices: invoiceRows ?? [],
      attachments: attachmentRows ?? [],
    });
  } catch (err) {
    return handleApiError(err, 'Unable to load patient portal');
  }
}
