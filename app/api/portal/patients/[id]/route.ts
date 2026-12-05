import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/connection';
import {
  authenticateRequest,
  canDoctorAccessPatient,
  hasPermission,
} from '@/lib/auth/rbac';
import { normalizePhoneNumber } from '@/lib/domain/booking';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'patients:read')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await context.params;
  const patientId = Number(id);
  if (!Number.isInteger(patientId) || patientId <= 0) {
    return NextResponse.json({ error: 'Invalid patient ID' }, { status: 400 });
  }

  if (user!.role_code === 'doctor' && !canDoctorAccessPatient(db, user!, patientId)) {
    return NextResponse.json({ error: 'Access denied to unassigned patient record' }, { status: 403 });
  }

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
  if (!patient) return NextResponse.json({ error: 'Patient not found' }, { status: 404 });

  const appointments = db
    .prepare(
      `SELECT a.*, d.display_name_en as doctor_en, d.display_name_ar as doctor_ar,
              s.name_en as specialty_en, s.name_ar as specialty_ar
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN specialties s ON s.id = a.specialty_id
       WHERE a.patient_id = ?
       ORDER BY a.appointment_date DESC, a.start_time DESC`
    )
    .all(patientId);

  const canSeeEmr = hasPermission(user, 'emr:read');
  const medicalHistory = canSeeEmr
    ? db.prepare('SELECT * FROM patient_medical_history WHERE patient_id = ?').get(patientId)
    : null;
  const encounters = canSeeEmr
    ? db
        .prepare(
          `SELECT e.*, d.display_name_en as doctor_en, d.display_name_ar as doctor_ar
           FROM encounters e
           JOIN doctors d ON d.id = e.doctor_id
           WHERE e.patient_id = ? ORDER BY e.encounter_date DESC`
        )
        .all(patientId)
    : [];

  const invoices = hasPermission(user, 'billing:read')
    ? db.prepare('SELECT * FROM invoices WHERE patient_id = ? ORDER BY issued_at DESC').all(patientId)
    : [];

  const policies = hasPermission(user, 'insurance:read')
    ? db
        .prepare(
          `SELECT pp.*, ip.name as provider_name, ip.approval_status as provider_approval_status
           FROM patient_policies pp
           JOIN insurance_providers ip ON ip.id = pp.provider_id
           WHERE pp.patient_id = ?`
        )
        .all(patientId)
    : [];

  const attachments = hasPermission(user, 'attachments:read')
    ? db
        .prepare(
          `SELECT id, category, original_filename, mime_type, size_bytes, created_at
           FROM medical_attachments WHERE patient_id = ? ORDER BY created_at DESC`
        )
        .all(patientId)
    : [];

  recordAuditLog(db, {
    user,
    action: 'PATIENT_RECORD_ACCESS',
    entityType: 'patient',
    entityId: patientId,
    summary: `Viewed patient record #${patientId} (${canSeeEmr ? 'with clinical summary' : 'demographics/operational'})`,
  });

  return NextResponse.json({
    patient,
    appointments,
    medicalHistory,
    encounters,
    invoices,
    policies,
    attachments,
    canSeeEmr,
  });
}

const UpdatePatientSchema = z.object({
  fullName: z.string().min(2).max(140).optional(),
  fullNameAr: z.string().max(140).optional(),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['male', 'female', 'unspecified']).optional(),
  phone: z.string().min(6).max(30).optional(),
  email: z.string().email().max(180).optional().or(z.literal('')),
  address: z.string().max(250).optional(),
  nationality: z.string().max(80).optional(),
  preferredLanguage: z.enum(['ar', 'en']).optional(),
  emergencyContactName: z.string().max(120).optional(),
  emergencyContactPhone: z.string().max(30).optional(),
  isInternational: z.boolean().optional(),
  notes: z.string().max(500).optional(),
  medicalHistory: z
    .object({
      bloodType: z.string().max(10).optional(),
      allergies: z.string().max(500).optional(),
      chronicConditions: z.string().max(500).optional(),
      currentMedications: z.string().max(500).optional(),
      pastSurgeries: z.string().max(500).optional(),
      familyHistory: z.string().max(500).optional(),
    })
    .optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'patients:write') && !hasPermission(user, 'emr:write')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await context.params;
  const patientId = Number(id);
  const parsed = UpdatePatientSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid input' }, { status: 400 });

  const d = parsed.data;
  if (d.medicalHistory && !hasPermission(user, 'emr:write')) {
    return NextResponse.json({ error: 'Clinical permissions required to edit medical history.' }, { status: 403 });
  }

  if (hasPermission(user, 'patients:write')) {
    const existing = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const nextPhone = d.phone ? d.phone.trim() : String(existing.phone);
    db.prepare(
      `UPDATE patients
       SET full_name = COALESCE(?, full_name),
           full_name_ar = COALESCE(?, full_name_ar),
           date_of_birth = COALESCE(?, date_of_birth),
           gender = COALESCE(?, gender),
           phone = ?,
           phone_normalized = ?,
           email = COALESCE(?, email),
           address = COALESCE(?, address),
           nationality = COALESCE(?, nationality),
           preferred_language = COALESCE(?, preferred_language),
           emergency_contact_name = COALESCE(?, emergency_contact_name),
           emergency_contact_phone = COALESCE(?, emergency_contact_phone),
           is_international = COALESCE(?, is_international),
           notes = COALESCE(?, notes),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.fullName ?? null,
      d.fullNameAr ?? null,
      d.dateOfBirth ?? null,
      d.gender ?? null,
      nextPhone,
      normalizePhoneNumber(nextPhone),
      d.email ?? null,
      d.address ?? null,
      d.nationality ?? null,
      d.preferredLanguage ?? null,
      d.emergencyContactName ?? null,
      d.emergencyContactPhone ?? null,
      d.isInternational === undefined ? null : d.isInternational ? 1 : 0,
      d.notes ?? null,
      patientId
    );
  }

  if (d.medicalHistory && hasPermission(user, 'emr:write')) {
    const mh = d.medicalHistory;
    db.prepare(
      `INSERT INTO patient_medical_history (patient_id, blood_type, allergies, chronic_conditions, current_medications, past_surgeries, family_history, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(patient_id) DO UPDATE SET
         blood_type = COALESCE(excluded.blood_type, blood_type),
         allergies = COALESCE(excluded.allergies, allergies),
         chronic_conditions = COALESCE(excluded.chronic_conditions, chronic_conditions),
         current_medications = COALESCE(excluded.current_medications, current_medications),
         past_surgeries = COALESCE(excluded.past_surgeries, past_surgeries),
         family_history = COALESCE(excluded.family_history, family_history),
         updated_by = excluded.updated_by,
         updated_at = datetime('now')`
    ).run(
      patientId,
      mh.bloodType ?? null,
      mh.allergies ?? '',
      mh.chronicConditions ?? '',
      mh.currentMedications ?? '',
      mh.pastSurgeries ?? '',
      mh.familyHistory ?? '',
      user!.id
    );
  }

  recordAuditLog(db, {
    user,
    action: 'PATIENT_UPDATED',
    entityType: 'patient',
    entityId: patientId,
    summary: `Updated patient #${patientId} profile${d.medicalHistory ? ' & clinical history' : ''}`,
  });

  return NextResponse.json({ ok: true });
}
