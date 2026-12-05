import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, withTransaction } from '@/lib/db/connection';
import {
  authenticateRequest,
  canDoctorAccessPatient,
  hasAnyPermission,
  hasPermission,
} from '@/lib/auth/rbac';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasAnyPermission(user, ['emr:read', 'lab:results_write'])) {
    return NextResponse.json({ error: 'Forbidden: clinical access required' }, { status: 403 });
  }

  const patientId = Number(req.nextUrl.searchParams.get('patientId') || 0);
  if (patientId > 0 && user!.role_code === 'doctor' && !canDoctorAccessPatient(db, user!, patientId)) {
    return NextResponse.json({ error: 'Access denied to unassigned patient clinical records' }, { status: 403 });
  }

  const whereClause = patientId > 0 ? 'WHERE e.patient_id = ?' : '';
  const params = patientId > 0 ? [patientId] : [];

  const encounters = db
    .prepare(
      `SELECT e.*, p.full_name as patient_name, p.patient_number,
              d.display_name_en as doctor_en, d.display_name_ar as doctor_ar
       FROM encounters e
       JOIN patients p ON p.id = e.patient_id
       JOIN doctors d ON d.id = e.doctor_id
       ${whereClause}
       ORDER BY e.encounter_date DESC, e.id DESC LIMIT 50`
    )
    .all(...params) as Array<{ id: number; patient_id: number }>;

  const diagStmt = db.prepare('SELECT * FROM diagnoses WHERE encounter_id = ?');
  const addendaStmt = db.prepare(
    `SELECT ea.*, u.full_name_en as author_name FROM encounter_addenda ea JOIN users u ON u.id = ea.author_id WHERE ea.encounter_id = ? ORDER BY ea.created_at ASC`
  );

  const enrichedEncounters = encounters.map((enc) => ({
    ...enc,
    diagnoses: diagStmt.all(enc.id),
    addenda: addendaStmt.all(enc.id),
  }));

  const rxWhere = patientId > 0 ? 'WHERE pr.patient_id = ?' : '';
  const prescriptions = db
    .prepare(
      `SELECT pr.*, p.full_name as patient_name, d.display_name_en as doctor_en, d.display_name_ar as doctor_ar, d.license_number
       FROM prescriptions pr
       JOIN patients p ON p.id = pr.patient_id
       JOIN doctors d ON d.id = pr.doctor_id
       ${rxWhere}
       ORDER BY pr.issued_at DESC LIMIT 50`
    )
    .all(...params) as Array<{ id: number }>;

  const rxItemStmt = db.prepare('SELECT * FROM prescription_items WHERE prescription_id = ?');
  const enrichedRx = prescriptions.map((r) => ({ ...r, items: rxItemStmt.all(r.id) }));

  const labWhere = patientId > 0 ? 'WHERE lo.patient_id = ?' : '';
  const labOrders = db
    .prepare(
      `SELECT lo.*, p.full_name as patient_name, d.display_name_en as doctor_en,
              lr.id as result_id, lr.result_summary, lr.reference_range, lr.abnormal_flag, lr.reviewed_at, lr.attachment_id
       FROM lab_orders lo
       JOIN patients p ON p.id = lo.patient_id
       JOIN doctors d ON d.id = lo.doctor_id
       LEFT JOIN lab_results lr ON lr.lab_order_id = lo.id
       ${labWhere}
       ORDER BY lo.ordered_at DESC LIMIT 50`
    )
    .all(...params);

  return NextResponse.json({
    encounters: enrichedEncounters,
    prescriptions: enrichedRx,
    labOrders,
  });
}

const EmrActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_encounter'),
    patientId: z.number().int().positive(),
    appointmentId: z.number().int().positive().optional(),
    doctorId: z.number().int().positive(),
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
    encounterId: z.number().int().positive(),
    reason: z.string().min(3).max(300),
    addendumText: z.string().min(3).max(3000),
  }),
  z.object({
    action: z.literal('create_prescription'),
    encounterId: z.number().int().positive(),
    patientId: z.number().int().positive(),
    doctorId: z.number().int().positive(),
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
    encounterId: z.number().int().positive().optional(),
    patientId: z.number().int().positive(),
    doctorId: z.number().int().positive(),
    testName: z.string().min(2).max(180),
    testCode: z.string().max(40).optional(),
    priority: z.enum(['routine', 'urgent', 'stat']).default('routine'),
    clinicalIndication: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal('record_lab_result'),
    labOrderId: z.number().int().positive(),
    resultSummary: z.string().min(2).max(2000),
    referenceRange: z.string().max(200).optional(),
    abnormalFlag: z.boolean().default(false),
    attachmentId: z.number().int().positive().optional(),
    markReviewedByDoctorId: z.number().int().positive().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = EmrActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid clinical payload', issues: parsed.error.issues }, { status: 400 });
  }

  const p = parsed.data;

  if (p.action === 'create_encounter') {
    if (!hasPermission(user, 'emr:write')) {
      return NextResponse.json({ error: 'Forbidden: licensed clinician permissions required' }, { status: 403 });
    }
    if (user.role_code === 'doctor' && !canDoctorAccessPatient(db, user, p.patientId)) {
      return NextResponse.json({ error: 'Access denied to unassigned patient' }, { status: 403 });
    }

    const encId = withTransaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO encounters (appointment_id, patient_id, doctor_id, encounter_date, chief_complaint, clinical_notes, examination_findings, vital_signs_json, treatment_plan, follow_up_instructions, status, signed_at, signed_by)
           VALUES (?, ?, ?, datetime('now'), ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          p.appointmentId ?? null,
          p.patientId,
          p.doctorId,
          p.chiefComplaint.trim(),
          p.clinicalNotes,
          p.examinationFindings,
          p.vitalSignsJson,
          p.treatmentPlan,
          p.followUpInstructions,
          p.signNow ? 'signed' : 'open',
          p.signNow ? new Date().toISOString() : null,
          p.signNow ? user.id : null
        );
      const id = Number(res.lastInsertRowid);
      for (const diag of p.diagnoses) {
        db.prepare(
          `INSERT INTO diagnoses (encounter_id, icd_code, description, diagnosis_type, approved_by_doctor_id)
           VALUES (?, ?, ?, ?, ?)`
        ).run(id, diag.icdCode ?? null, diag.description.trim(), diag.diagnosisType, p.doctorId);
      }
      if (p.appointmentId) {
        db.prepare(`UPDATE appointments SET status = 'completed', updated_at = datetime('now') WHERE id = ?`).run(
          p.appointmentId
        );
      }
      recordAuditLog(db, {
        user,
        action: 'ENCOUNTER_CREATED',
        entityType: 'encounter',
        entityId: id,
        summary: `Created clinical encounter #${id} for patient #${p.patientId}`,
      });
      return id;
    });
    return NextResponse.json({ encounterId: encId }, { status: 201 });
  }

  if (p.action === 'add_addendum') {
    if (!hasPermission(user, 'emr:write')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    withTransaction(db, () => {
      db.prepare(
        `INSERT INTO encounter_addenda (encounter_id, author_id, reason, addendum_text) VALUES (?, ?, ?, ?)`
      ).run(p.encounterId, user.id, p.reason.trim(), p.addendumText.trim());
      db.prepare(`UPDATE encounters SET status = 'amended', updated_at = datetime('now') WHERE id = ?`).run(
        p.encounterId
      );
      recordAuditLog(db, {
        user,
        action: 'ENCOUNTER_AMENDED',
        entityType: 'encounter',
        entityId: p.encounterId,
        summary: `Added clinical addendum to encounter #${p.encounterId}: ${p.reason.trim()}`,
      });
    });
    return NextResponse.json({ ok: true }, { status: 201 });
  }

  if (p.action === 'create_prescription') {
    if (!hasPermission(user, 'prescriptions:write')) {
      return NextResponse.json({ error: 'Forbidden: prescribing clinician permissions required' }, { status: 403 });
    }
    const rx = withTransaction(db, () => {
      const seq = (db.prepare('SELECT COUNT(*) as cnt FROM prescriptions').get() as { cnt: number }).cnt + 1;
      const rxNum = `RX-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}-${crypto
        .randomBytes(1)
        .toString('hex')
        .toUpperCase()}`;
      const res = db
        .prepare(
          `INSERT INTO prescriptions (prescription_number, encounter_id, patient_id, doctor_id, status, notes)
           VALUES (?, ?, ?, ?, 'issued', ?)`
        )
        .run(rxNum, p.encounterId, p.patientId, p.doctorId, p.notes ?? null);
      const rxId = Number(res.lastInsertRowid);
      for (const item of p.items) {
        db.prepare(
          `INSERT INTO prescription_items (prescription_id, medication_name, dosage, frequency, duration, instructions)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(rxId, item.medicationName, item.dosage, item.frequency, item.duration, item.instructions ?? null);
      }
      recordAuditLog(db, {
        user,
        action: 'PRESCRIPTION_ISSUED',
        entityType: 'prescription',
        entityId: rxId,
        summary: `Issued prescription ${rxNum} for patient #${p.patientId}`,
      });
      return { prescriptionId: rxId, prescriptionNumber: rxNum };
    });
    return NextResponse.json(rx, { status: 201 });
  }

  if (p.action === 'create_lab_order') {
    if (!hasPermission(user, 'lab:order')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const seq = (db.prepare('SELECT COUNT(*) as cnt FROM lab_orders').get() as { cnt: number }).cnt + 1;
    const orderNumber = `LAB-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;
    const res = db
      .prepare(
        `INSERT INTO lab_orders (order_number, encounter_id, patient_id, doctor_id, test_name, test_code, priority, clinical_indication)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        orderNumber,
        p.encounterId ?? null,
        p.patientId,
        p.doctorId,
        p.testName.trim(),
        p.testCode ?? null,
        p.priority,
        p.clinicalIndication ?? null
      );
    recordAuditLog(db, {
      user,
      action: 'LAB_ORDER_CREATED',
      entityType: 'lab_order',
      entityId: Number(res.lastInsertRowid),
      summary: `Ordered lab test ${orderNumber} (${p.testName}) for patient #${p.patientId}`,
    });
    return NextResponse.json({ labOrderId: Number(res.lastInsertRowid), orderNumber }, { status: 201 });
  }

  if (!hasPermission(user, 'lab:results_write')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO lab_results (lab_order_id, result_summary, reference_range, abnormal_flag, attachment_id, entered_by, reviewed_by_doctor_id, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      p.labOrderId,
      p.resultSummary.trim(),
      p.referenceRange ?? null,
      p.abnormalFlag ? 1 : 0,
      p.attachmentId ?? null,
      user.id,
      p.markReviewedByDoctorId ?? null,
      p.markReviewedByDoctorId ? new Date().toISOString() : null
    );
    db.prepare(`UPDATE lab_orders SET status = ? WHERE id = ?`).run(
      p.markReviewedByDoctorId ? 'reviewed' : 'result_ready',
      p.labOrderId
    );
    recordAuditLog(db, {
      user,
      action: 'LAB_RESULT_RECORDED',
      entityType: 'lab_order',
      entityId: p.labOrderId,
      summary: `Recorded lab result for order #${p.labOrderId}`,
    });
  });

  return NextResponse.json({ ok: true }, { status: 201 });
}
