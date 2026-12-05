import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, withTransaction } from '@/lib/db/connection';
import { hashPassword, signSessionToken, checkRateLimit } from '@/lib/auth/crypto';
import { loadAuthenticatedUser } from '@/lib/auth/rbac';
import { recordAuditLog } from '@/lib/audit';

const BootstrapSchema = z.object({
  email: z.string().email().max(180),
  fullNameEn: z.string().min(2).max(120),
  fullNameAr: z.string().min(2).max(120),
  password: z.string().min(8).max(128),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`bootstrap:${ip}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  if (process.env.PROMED_ADMIN_PASSCODE?.trim()) {
    return NextResponse.json(
      { error: 'Bootstrap locked because PROMED_ADMIN_PASSCODE is configured.' },
      { status: 403 }
    );
  }

  const parsed = BootstrapSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid setup details', issues: parsed.error.issues }, { status: 400 });
  }

  const db = getDb();
  const result = withTransaction(db, () => {
    const existingAdmin = (
      db
        .prepare(
          `SELECT COUNT(*) as cnt FROM users u
           JOIN roles r ON r.id = u.role_id
           WHERE r.code = 'super_admin' AND u.is_active = 1`
        )
        .get() as { cnt: number }
    ).cnt;

    if (existingAdmin > 0) {
      return { locked: true as const };
    }

    const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
    const role = db.prepare("SELECT id FROM roles WHERE code = 'super_admin'").get() as { id: number };
    const passwordHash = hashPassword(parsed.data.password);

    const ins = db
      .prepare(
        `INSERT INTO users (branch_id, role_id, email, full_name_en, full_name_ar, password_hash, preferred_language)
         VALUES (?, ?, ?, ?, ?, ?, 'ar')`
      )
      .run(
        branch.id,
        role.id,
        parsed.data.email.trim().toLowerCase(),
        parsed.data.fullNameEn.trim(),
        parsed.data.fullNameAr.trim(),
        passwordHash
      );

    const userId = Number(ins.lastInsertRowid);
    const authUser = loadAuthenticatedUser(db, userId)!;
    recordAuditLog(db, {
      user: authUser,
      action: 'ADMIN_BOOTSTRAP',
      entityType: 'user',
      entityId: userId,
      summary: 'Initial Super Administrator account claimed and secured.',
      ipAddress: ip,
    });
    return { locked: false as const, authUser };
  });

  if (result.locked) {
    return NextResponse.json({ error: 'Super Administrator is already configured.' }, { status: 409 });
  }

  const token = signSessionToken({
    uid: result.authUser.id,
    email: result.authUser.email,
    role: result.authUser.role_code,
  });

  return NextResponse.json({
    token,
    user: {
      id: result.authUser.id,
      email: result.authUser.email,
      full_name_en: result.authUser.full_name_en,
      full_name_ar: result.authUser.full_name_ar,
      role_code: result.authUser.role_code,
      permissions: Array.from(result.authUser.permissions),
    },
  });
}
