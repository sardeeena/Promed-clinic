import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, withTransaction } from '@/lib/db/connection';
import { hashPassword, signSessionToken, checkRateLimit } from '@/lib/auth/crypto';
import { loadAuthenticatedUser } from '@/lib/auth/rbac';
import { normalizePhoneNumber } from '@/lib/domain/booking';
import { recordAuditLog } from '@/lib/audit';

const RegisterPatientSchema = z.object({
  fullName: z.string().min(2).max(140),
  phone: z.string().min(7).max(30),
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  preferredLanguage: z.enum(['ar', 'en']).default('ar'),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`reg_patient:${ip}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const parsed = RegisterPatientSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid registration data', issues: parsed.error.issues }, { status: 400 });
  }

  const db = getDb();
  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const normPhone = normalizePhoneNumber(parsed.data.phone);

  try {
    const out = withTransaction(db, () => {
      const existingUser = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(normalizedEmail);
      if (existingUser) {
        return { error: 'An account with this email already exists.' as const };
      }

      const role = db.prepare("SELECT id FROM roles WHERE code = 'patient'").get() as { id: number };
      const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
      const pwHash = hashPassword(parsed.data.password);

      const userRes = db
        .prepare(
          `INSERT INTO users (branch_id, role_id, email, phone, full_name_en, full_name_ar, password_hash, preferred_language)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          branch.id,
          role.id,
          normalizedEmail,
          parsed.data.phone.trim(),
          parsed.data.fullName.trim(),
          parsed.data.fullName.trim(),
          pwHash,
          parsed.data.preferredLanguage
        );
      const userId = Number(userRes.lastInsertRowid);

      // Link to existing unlinked patient record if matching normalized phone, else create new patient record
      const existingPatient = db
        .prepare('SELECT id FROM patients WHERE phone_normalized = ? AND user_id IS NULL LIMIT 1')
        .get(normPhone) as { id: number } | undefined;

      if (existingPatient) {
        db.prepare('UPDATE patients SET user_id = ?, email = COALESCE(email, ?) WHERE id = ?').run(
          userId,
          normalizedEmail,
          existingPatient.id
        );
      } else {
        const count = (db.prepare('SELECT COUNT(*) as cnt FROM patients').get() as { cnt: number }).cnt + 1;
        const patNum = `PRM-P-${String(count).padStart(5, '0')}`;
        const patRes = db
          .prepare(
            `INSERT INTO patients (patient_number, user_id, branch_id, full_name, phone, phone_normalized, email, preferred_language)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            patNum,
            userId,
            branch.id,
            parsed.data.fullName.trim(),
            parsed.data.phone.trim(),
            normPhone,
            normalizedEmail,
            parsed.data.preferredLanguage
          );
        const patientId = Number(patRes.lastInsertRowid);
        db.prepare('INSERT INTO patient_medical_history (patient_id) VALUES (?)').run(patientId);
      }

      const authUser = loadAuthenticatedUser(db, userId)!;
      recordAuditLog(db, {
        user: authUser,
        action: 'PATIENT_PORTAL_REGISTER',
        entityType: 'patient',
        entityId: authUser.patient_id,
        summary: `Patient portal account registered (${normalizedEmail}).`,
        ipAddress: ip,
      });
      return { authUser };
    });

    if ('error' in out) {
      return NextResponse.json({ error: out.error }, { status: 409 });
    }

    const token = signSessionToken({
      uid: out.authUser.id,
      email: out.authUser.email,
      role: out.authUser.role_code,
    });

    return NextResponse.json({
      token,
      user: {
        id: out.authUser.id,
        email: out.authUser.email,
        full_name_en: out.authUser.full_name_en,
        full_name_ar: out.authUser.full_name_ar,
        role_code: out.authUser.role_code,
        patient_id: out.authUser.patient_id,
        permissions: Array.from(out.authUser.permissions),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Registration failed' },
      { status: 500 }
    );
  }
}
