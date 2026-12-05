import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, withTransaction } from '@/lib/db/connection';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { findPotentialDuplicatePatients, normalizePhoneNumber } from '@/lib/domain/booking';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'patients:read')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const q = req.nextUrl.searchParams.get('q')?.trim() ?? '';
  const intlFilter = req.nextUrl.searchParams.get('international');

  let sql = `SELECT p.id, p.patient_number, p.full_name, p.full_name_ar, p.date_of_birth, p.gender,
                    p.phone, p.email, p.nationality, p.preferred_language, p.is_international, p.created_at
             FROM patients p WHERE 1=1`;
  const params: Array<string | number> = [];

  if (user!.role_code === 'doctor' && user!.doctor_id) {
    sql += ` AND (EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = p.id AND a.doctor_id = ?)
              OR EXISTS (SELECT 1 FROM encounters e WHERE e.patient_id = p.id AND e.doctor_id = ?))`;
    params.push(user!.doctor_id, user!.doctor_id);
  }

  if (q) {
    sql += ` AND (p.full_name LIKE ? OR p.full_name_ar LIKE ? OR p.patient_number LIKE ? OR p.phone LIKE ? OR p.email LIKE ?)`;
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }

  if (intlFilter === '1') {
    sql += ` AND p.is_international = 1`;
  }

  sql += ` ORDER BY p.created_at DESC LIMIT 100`;
  const patients = db.prepare(sql).all(...params);
  return NextResponse.json({ patients });
}

const CreatePatientSchema = z.object({
  fullName: z.string().min(2).max(140),
  fullNameAr: z.string().max(140).optional(),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['male', 'female', 'unspecified']).default('unspecified'),
  phone: z.string().min(6).max(30),
  email: z.string().email().max(180).optional().or(z.literal('')),
  nationalIdOrPassport: z.string().max(60).optional(),
  address: z.string().max(250).optional(),
  nationality: z.string().max(80).default('Egyptian'),
  preferredLanguage: z.enum(['ar', 'en']).default('ar'),
  emergencyContactName: z.string().max(120).optional(),
  emergencyContactPhone: z.string().max(30).optional(),
  isInternational: z.boolean().default(false),
  notes: z.string().max(500).optional(),
  confirmAllowDuplicate: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'patients:write')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const parsed = CreatePatientSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid patient data', issues: parsed.error.issues }, { status: 400 });
  }

  const d = parsed.data;
  const duplicates = findPotentialDuplicatePatients(db, {
    phone: d.phone,
    email: d.email,
    nationalIdOrPassport: d.nationalIdOrPassport,
  });

  if (duplicates.length > 0 && !d.confirmAllowDuplicate) {
    return NextResponse.json(
      {
        error: 'Potential duplicate patient record found.',
        duplicateMatches: duplicates,
      },
      { status: 409 }
    );
  }

  const created = withTransaction(db, () => {
    const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
    const count = (db.prepare('SELECT COUNT(*) as cnt FROM patients').get() as { cnt: number }).cnt + 1;
    const patientNumber = `PRM-P-${String(count).padStart(5, '0')}`;

    const res = db
      .prepare(
        `INSERT INTO patients (patient_number, branch_id, full_name, full_name_ar, date_of_birth, gender, phone, phone_normalized, email, national_id_or_passport, address, nationality, preferred_language, emergency_contact_name, emergency_contact_phone, is_international, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        patientNumber,
        branch.id,
        d.fullName.trim(),
        d.fullNameAr?.trim() || null,
        d.dateOfBirth || null,
        d.gender,
        d.phone.trim(),
        normalizePhoneNumber(d.phone),
        d.email?.trim() || null,
        d.nationalIdOrPassport?.trim() || null,
        d.address?.trim() || null,
        d.nationality.trim(),
        d.preferredLanguage,
        d.emergencyContactName?.trim() || null,
        d.emergencyContactPhone?.trim() || null,
        d.isInternational ? 1 : 0,
        d.notes?.trim() || null
      );

    const patientId = Number(res.lastInsertRowid);
    db.prepare('INSERT INTO patient_medical_history (patient_id, updated_by) VALUES (?, ?)').run(
      patientId,
      user!.id
    );

    recordAuditLog(db, {
      user,
      action: 'PATIENT_CREATED',
      entityType: 'patient',
      entityId: patientId,
      summary: `Registered patient ${patientNumber} (${d.fullName.trim()})`,
    });

    return db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
  });

  return NextResponse.json({ patient: created }, { status: 201 });
}
