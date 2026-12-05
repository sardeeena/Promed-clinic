import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db/connection';
import { authenticateRequest } from '@/lib/auth/rbac';

export async function GET(req: NextRequest) {
  const db = getDb();
  const adminCount = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE r.code = 'super_admin' AND u.is_active = 1`
      )
      .get() as { cnt: number }
  ).cnt;

  const hasEnvPasscode = Boolean(process.env.PROMED_ADMIN_PASSCODE?.trim());
  const user = authenticateRequest(db, req);

  return NextResponse.json({
    needsBootstrap: adminCount === 0 && !hasEnvPasscode,
    hasEnvPasscode,
    user: user
      ? {
          id: user.id,
          email: user.email,
          full_name_en: user.full_name_en,
          full_name_ar: user.full_name_ar,
          role_code: user.role_code,
          doctor_id: user.doctor_id,
          patient_id: user.patient_id,
          permissions: Array.from(user.permissions),
        }
      : null,
  });
}
