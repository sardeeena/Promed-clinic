import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import {
  authenticateRequest,
  canDoctorAccessPatient,
  hasAnyPermission,
  hasPermission,
} from '@/lib/auth/rbac';
import { recordAuditLog } from '@/lib/audit';
import { handleApiError, jsonNoStore } from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasAnyPermission(auth.user, ['emr:read', 'lab:results_write'])) {
      return jsonNoStore({ error: 'Forbidden: clinical access required' }, { status: 403 });
    }

    const patientId = req.nextUrl.searchParams.get('patientId')?.trim() || '';
    if (patientId && !z.string().uuid().safeParse(patientId).success) {
      return jsonNoStore({ error: 'Invalid patientId' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    if (patientId && auth.user.role_code === 'doctor' && !(await canDoctorAccessPatient(admin, auth.user, patientId))) {
      return jsonNoStore({ error: 'Access denied to unassigned patient clinical records' }, { status: 403 });
    }

    const isDocScoped = auth.user.role_code === 'doctor' && Boolean(auth.user.doctor_id);

    let encQuery = admin
      .from('clinical_encounters')
      .select(
        `*,
         patients!inner(full_name, patient_number),
         doctors!inner(display_name_en, display_name_ar),
         diagnoses(*),
         clinical_record_amendments(*, profiles:author_profile_id(full_name_en))`
      )
      .order('encounter_date', { ascending: false })
      .limit(50);

    let rxQuery = admin
      .from('prescriptions')
      .select(
        `*,
         patients!inner(full_name),
         doctors!inner(display_name_en, display_name_ar, license_number),
         prescription_items(*)`
      )
      .order('issued_at', { ascending: false })
      .limit(50);

    let labQuery = admin
      .from('laboratory_orders')
      .select(
        `*,
         patients!inner(full_name),
         doctors!inner(display_name_en),
         laboratory_results(id, result_summary, reference_range, abnormal_flag, reviewed_at, attachment_id)`
      )
      .order('ordered_at', { ascending: false })
      .limit(50);

    if (patientId) {
      encQuery = encQuery.eq('patient_id', patientId);
      rxQuery = rxQuery.eq('patient_id', patientId);
      labQuery = labQuery.eq('patient_id', patientId);
    }
    if (isDocScoped && auth.user.doctor_id) {
      encQuery = encQuery.eq('doctor_id', auth.user.doctor_id);
      rxQuery = rxQuery.eq('doctor_id', auth.user.doctor_id);
      labQuery = labQuery.eq('doctor_id', auth.user.doctor_id);
    }

    const [{ data: encRows, error: encErr }, { data: rxRows, error: rxErr }, { data: labRows, error: labErr }] =
      await Promise.all([encQuery, rxQuery, labQuery]);

    if (encErr || rxErr || labErr) {
      return jsonNoStore(
        { error: encErr?.message || rxErr?.message || labErr?.message || 'Unable to load EMR records' },
        { status: 500 }
      );
    }

    const encounters = (encRows ?? []).map((enc) => {
      const p = enc.patients as unknown as { full_name: string; patient_number: string };
      const d = enc.doctors as unknown as { display_name_en: string; display_name_ar: string };
      const amendments = (enc.clinical_record_amendments as unknown as Array<Record<string, unknown>> | null) ?? [];
      return {
        ...enc,
        patient_name: p.full_name,
        patient_number: p.patient_number,
        doctor_en: d.display_name_en,
        doctor_ar: d.display_name_ar,
        diagnoses: (enc.diagnoses as unknown[]) ?? [],
        addenda: amendments.map((a) => ({
          id: a.id,
          reason: a.reason,
          addendum_text: a.amendment_text,
          author_name: ((a.profiles as { full_name_en?: string } | null)?.full_name_en) ?? 'Clinician',
          created_at: a.created_at,
        })),
      };
    });

    const prescriptions = (rxRows ?? []).map((rx) => {
      const p = rx.patients as unknown as { full_name: string };
      const d = rx.doctors as unknown as { display_name_en: string; display_name_ar: string; license_number: string | null };
      return {
        ...rx,
        patient_name: p.full_name,
        doctor_en: d.display_name_en,
        doctor_ar: d.display_name_ar,
        license_number: d.license_number,
        items: (rx.prescription_items as unknown[]) ?? [],
      };
    });

    const labOrders = (labRows ?? []).map((lo) => {
      const p = lo.patients as unknown as { full_name: string };
      const d = lo.doctors as unknown as { display_name_en: string };
      const resArr = Array.isArray(lo.laboratory_results)
        ? lo.laboratory_results
        : lo.laboratory_results
        ? [lo.laboratory_results]
        : [];
      const lr = resArr[0] as
        | {
            id?: string;
            result_summary?: string;
            reference_range?: string | null;
            abnormal_flag?: boolean;
            reviewed_at?: string | null;
            attachment_id?: string | null;
          }
        | undefined;
      return {
        ...lo,
        patient_name: p.full_name,
        doctor_en: d.display_name_en,
        result_id: lr?.id ?? null,
        result_summary: lr?.result_summary ?? null,
        reference_range: lr?.reference_range ?? null,
        abnormal_flag: lr?.abnormal_flag ? 1 : 0,
        reviewed_at: lr?.reviewed_at ?? null,
        attachment_id: lr?.attachment_id ?? null,
      };
    });

    return jsonNoStore({ encounters, prescriptions, labOrders });
  } catch (err) {
    return handleApiError(err, 'Unable to load EMR records');
  }
}

const EmrActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_encounter'),
    patientId: z.string().uuid(),
    appointmentId: z.string().uuid().optional(),
    doctorId: z.string().uuid(),
    chiefComplaint: z.string().min(2).max(500),
    clinicalNotes: z.string().max(4000).default(''),
    examinationFindings: z.string().max(4000).default(''),
    vitalSignsJson: z.string().max(1000).default('{}'),
    treatmentPlan: z.string().max(3000).default(''),
    followUpInstructions: z.string().max(1000).default(''),
    signNow: z.boolean().default(false),
    diagnoses: z
      .array(
        z.object({
          icdCode: z.string().max(20).optional(),
          description: z.string().min(2).max(300),
          diagnosisType: z.enum(['primary', 'secondary', 'differential']).default('primary'),
        })
      )
      .default([]),
  }),
  z.object({
    action: z.literal('add_addendum'),
    encounterId: z.string().uuid(),
    reason: z.string().min(3).max(300),
    addendumText: z.string().min(3).max(3000),
  }),
  z.object({
    action: z.literal('create_prescription'),
    encounterId: z.string().uuid(),
    patientId: z.string().uuid(),
    doctorId: z.string().uuid(),
    notes: z.string().max(600).optional(),
    items: z
      .array(
        z.object({
          medicationName: z.string().min(2).max(160),
          dosage: z.string().min(1).max(80),
          frequency: z.string().min(1).max(80),
          duration: z.string().min(1).max(80),
          instructions: z.string().max(240).optional(),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal('create_lab_order'),
    encounterId: z.string().uuid().optional(),
    patientId: z.string().uuid(),
    doctorId: z.string().uuid(),
    testName: z.string().min(2).max(180),
    testCode: z.string().max(40).optional(),
    priority: z.enum(['routine', 'urgent', 'stat']).default('routine'),
    clinicalIndication: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal('record_lab_result'),
    labOrderId: z.string().uuid(),
    resultSummary: z.string().min(2).max(2000),
    referenceRange: z.string().max(200).optional(),
    abnormalFlag: z.boolean().default(false),
    attachmentId: z.string().uuid().optional(),
    markReviewedByDoctorId: z.string().uuid().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });

    const parsed = EmrActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid clinical payload', issues: parsed.error.issues }, { status: 400 });
    }

    const p = parsed.data;
    const admin = getSupabaseAdminClient();

    if (p.action === 'create_encounter') {
      if (!hasPermission(auth.user, 'emr:write')) {
        return jsonNoStore({ error: 'Forbidden: licensed clinician permissions required' }, { status: 403 });
      }
      if (auth.user.role_code === 'doctor' && !(await canDoctorAccessPatient(admin, auth.user, p.patientId))) {
        return jsonNoStore({ error: 'Access denied to unassigned patient' }, { status: 403 });
      }

      let vitalsObj: Record<string, unknown> = {};
      try {
        vitalsObj = JSON.parse(p.vitalSignsJson || '{}') as Record<string, unknown>;
      } catch {
        vitalsObj = {};
      }

      const { data: enc, error: encErr } = await admin
        .from('clinical_encounters')
        .insert({
          appointment_id: p.appointmentId ?? null,
          patient_id: p.patientId,
          doctor_id: p.doctorId,
          chief_complaint: p.chiefComplaint.trim(),
          clinical_notes: p.clinicalNotes,
          examination_findings: p.examinationFindings,
          treatment_plan: p.followUpInstructions
            ? `${p.treatmentPlan}${p.treatmentPlan ? '\n' : ''}Follow-up: ${p.followUpInstructions}`
            : p.treatmentPlan,
          vitals_json: vitalsObj,
          status: p.signNow ? 'signed' : 'draft',
          signed_at: p.signNow ? new Date().toISOString() : null,
          signed_by: p.signNow ? auth.user.id : null,
        })
        .select('id')
        .single();

      if (encErr || !enc) {
        return jsonNoStore({ error: encErr?.message || 'Unable to create encounter' }, { status: 400 });
      }

      if (p.diagnoses.length > 0) {
        await admin.from('diagnoses').insert(
          p.diagnoses.map((diag) => ({
            encounter_id: enc.id,
            icd_code: diag.icdCode?.trim() || null,
            description: diag.description.trim(),
            diagnosis_type: diag.diagnosisType,
          }))
        );
      }

      if (p.appointmentId) {
        await admin
          .from('appointments')
          .update({ status: 'completed', completed_at: new Date().toISOString() })
          .eq('id', p.appointmentId);
      }

      await recordAuditLog({
        user: auth.user,
        action: 'ENCOUNTER_CREATED',
        entityType: 'encounter',
        entityId: enc.id,
        summary: `Created clinical encounter ${enc.id} for patient ${p.patientId}`,
      });

      return jsonNoStore({ encounterId: enc.id }, { status: 201 });
    }

    if (p.action === 'add_addendum') {
      if (!hasPermission(auth.user, 'emr:write')) {
        return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      }
      const { error: addErr } = await admin.from('clinical_record_amendments').insert({
        encounter_id: p.encounterId,
        author_profile_id: auth.user.id,
        reason: p.reason.trim(),
        amendment_text: p.addendumText.trim(),
      });
      if (addErr) return jsonNoStore({ error: addErr.message }, { status: 400 });

      await recordAuditLog({
        user: auth.user,
        action: 'ENCOUNTER_AMENDED',
        entityType: 'encounter',
        entityId: p.encounterId,
        summary: `Added clinical addendum to encounter ${p.encounterId}: ${p.reason.trim()}`,
      });
      return jsonNoStore({ ok: true }, { status: 201 });
    }

    if (p.action === 'create_prescription') {
      if (!hasPermission(auth.user, 'prescriptions:write')) {
        return jsonNoStore({ error: 'Forbidden: prescribing clinician permissions required' }, { status: 403 });
      }
      const { count } = await admin.from('prescriptions').select('id', { count: 'exact', head: true });
      const rxNum = `RX-${new Date().getFullYear()}-${String((count ?? 0) + 1001).padStart(5, '0')}-${crypto
        .randomBytes(1)
        .toString('hex')
        .toUpperCase()}`;

      const { data: rx, error: rxErr } = await admin
        .from('prescriptions')
        .insert({
          prescription_number: rxNum,
          encounter_id: p.encounterId,
          patient_id: p.patientId,
          doctor_id: p.doctorId,
          status: 'issued',
          notes: p.notes ?? null,
        })
        .select('id, prescription_number')
        .single();

      if (rxErr || !rx) {
        return jsonNoStore({ error: rxErr?.message || 'Unable to issue prescription' }, { status: 400 });
      }

      await admin.from('prescription_items').insert(
        p.items.map((item) => ({
          prescription_id: rx.id,
          medication_name: item.medicationName,
          dosage: item.dosage,
          frequency: item.frequency,
          duration: item.duration,
          instructions: item.instructions ?? null,
        }))
      );

      await recordAuditLog({
        user: auth.user,
        action: 'PRESCRIPTION_ISSUED',
        entityType: 'prescription',
        entityId: rx.id,
        summary: `Issued prescription ${rx.prescription_number} for patient ${p.patientId}`,
      });

      return jsonNoStore({ prescriptionId: rx.id, prescriptionNumber: rx.prescription_number }, { status: 201 });
    }

    if (p.action === 'create_lab_order') {
      if (!hasPermission(auth.user, 'lab:order')) {
        return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      }
      const { count } = await admin.from('laboratory_orders').select('id', { count: 'exact', head: true });
      const orderNumber = `LAB-${new Date().getFullYear()}-${String((count ?? 0) + 1001).padStart(5, '0')}-${crypto
        .randomBytes(1)
        .toString('hex')
        .toUpperCase()}`;

      const { data: lo, error: loErr } = await admin
        .from('laboratory_orders')
        .insert({
          order_number: orderNumber,
          encounter_id: p.encounterId ?? null,
          patient_id: p.patientId,
          doctor_id: p.doctorId,
          test_name: p.testName.trim(),
          priority: p.priority,
          clinical_indication: p.clinicalIndication ?? null,
          status: 'ordered',
        })
        .select('id, order_number')
        .single();

      if (loErr || !lo) {
        return jsonNoStore({ error: loErr?.message || 'Unable to create lab order' }, { status: 400 });
      }

      if (p.testCode) {
        await admin.from('laboratory_order_items').insert({
          lab_order_id: lo.id,
          test_code: p.testCode.trim(),
          test_name: p.testName.trim(),
        });
      }

      await recordAuditLog({
        user: auth.user,
        action: 'LAB_ORDER_CREATED',
        entityType: 'lab_order',
        entityId: lo.id,
        summary: `Ordered lab test ${lo.order_number} (${p.testName}) for patient ${p.patientId}`,
      });

      return jsonNoStore({ labOrderId: lo.id, orderNumber: lo.order_number }, { status: 201 });
    }

    if (!hasPermission(auth.user, 'lab:results_write')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const { error: resErr } = await admin.from('laboratory_results').insert({
      lab_order_id: p.labOrderId,
      result_summary: p.resultSummary.trim(),
      reference_range: p.referenceRange ?? null,
      abnormal_flag: p.abnormalFlag,
      attachment_id: p.attachmentId ?? null,
      entered_by: auth.user.id,
      reviewed_by_doctor_id: p.markReviewedByDoctorId ?? null,
      reviewed_at: p.markReviewedByDoctorId ? new Date().toISOString() : null,
    });
    if (resErr) return jsonNoStore({ error: resErr.message }, { status: 400 });

    await admin
      .from('laboratory_orders')
      .update({ status: p.markReviewedByDoctorId ? 'reviewed' : 'result_entered' })
      .eq('id', p.labOrderId);

    await recordAuditLog({
      user: auth.user,
      action: 'LAB_RESULT_RECORDED',
      entityType: 'lab_order',
      entityId: p.labOrderId,
      summary: `Recorded lab result for order ${p.labOrderId}`,
    });

    return jsonNoStore({ ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'Unable to process clinical request');
  }
}
