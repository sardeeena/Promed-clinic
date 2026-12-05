import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/connection';
import {
  checkRateLimit,
  signSessionToken,
  verifyPassword,
  verifyTotpCode,
} from '@/lib/auth/crypto';
import { loadAuthenticatedUser } from '@/lib/auth/rbac';
import { recordAuditLog } from '@/lib/audit';

const LoginSchema = z.object({
  email: z.string().email().max(180).optional(),
  password: z.string().min(1).max(128),
  totpCode: z.string().optional(),
  mode: z.enum(['credentials', 'passcode']).optional(),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`login:${ip}`, 15, 60_000)) {
    return NextResponse.json({ error: 'Too many login attempts. Please wait a minute.' }, { status: 429 });
  }

  const parsed = LoginSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid login payload' }, { status: 400 });
  }

  const db = getDb();
  const envPasscode = process.env.PROMED_ADMIN_PASSCODE?.trim();

  // Optional env-passcode override for super_admin
  if (parsed.data.mode === 'passcode' || (!parsed.data.email && envPasscode)) {
    if (!envPasscode) {
      return NextResponse.json({ error: 'Passcode login is not configured.' }, { status: 403 });
    }
    const a = Buffer.from(parsed.data.password);
    const b = Buffer.from(envPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      recordAuditLog(db, {
        userEmail: 'passcode_attempt',
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        summary: 'Failed admin passcode login attempt.',
        ipAddress: ip,
      });
      return NextResponse.json({ error: 'Invalid admin passcode' }, { status: 401 });
    }
    const adminRow = db
      .prepare(
        `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
         WHERE r.code = 'super_admin' AND u.is_active = 1 LIMIT 1`
      )
      .get() as { id: number } | undefined;

    if (!adminRow) {
      return NextResponse.json({ error: 'No active super_admin user record found.' }, { status: 404 });
    }
    const user = loadAuthenticatedUser(db, adminRow.id)!;
    const token = signSessionToken({ uid: user.id, email: user.email, role: user.role_code });
    recordAuditLog(db, {
      user,
      action: 'LOGIN_SUCCESS',
      entityType: 'auth',
      entityId: user.id,
      summary: 'Signed in via server passcode.',
      ipAddress: ip,
    });
    return NextResponse.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        full_name_en: user.full_name_en,
        full_name_ar: user.full_name_ar,
        role_code: user.role_code,
        doctor_id: user.doctor_id,
        patient_id: user.patient_id,
        permissions: Array.from(user.permissions),
      },
    });
  }

  if (!parsed.data.email) {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 });
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT id, password_hash, mfa_enabled, mfa_secret, is_active
       FROM users WHERE LOWER(email) = ?`
    )
    .get(normalizedEmail) as
    | {
        id: number;
        password_hash: string;
        mfa_enabled: number;
        mfa_secret: string | null;
        is_active: number;
      }
    | undefined;

  if (!row || !row.is_active || !verifyPassword(parsed.data.password, row.password_hash)) {
    recordAuditLog(db, {
      userEmail: normalizedEmail,
      action: 'LOGIN_FAILED',
      entityType: 'auth',
      summary: `Failed sign-in attempt for ${normalizedEmail}`,
      ipAddress: ip,
    });
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
  }

  if (row.mfa_enabled && row.mfa_secret) {
    if (!parsed.data.totpCode) {
      return NextResponse.json({ error: 'MFA verification code required', mfaRequired: true }, { status: 401 });
    }
    if (!verifyTotpCode(row.mfa_secret, parsed.data.totpCode)) {
      recordAuditLog(db, {
        userEmail: normalizedEmail,
        action: 'LOGIN_MFA_FAILED',
        entityType: 'auth',
        entityId: row.id,
        summary: `Invalid MFA TOTP code for ${normalizedEmail}`,
        ipAddress: ip,
      });
      return NextResponse.json({ error: 'Invalid MFA verification code', mfaRequired: true }, { status: 401 });
    }
  }

  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(row.id);
  const user = loadAuthenticatedUser(db, row.id)!;
  const token = signSessionToken({ uid: user.id, email: user.email, role: user.role_code });

  recordAuditLog(db, {
    user,
    action: 'LOGIN_SUCCESS',
    entityType: 'auth',
    entityId: user.id,
    summary: `Signed in as ${user.role_code}`,
    ipAddress: ip,
  });

  return NextResponse.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      full_name_en: user.full_name_en,
      full_name_ar: user.full_name_ar,
      role_code: user.role_code,
      doctor_id: user.doctor_id,
      patient_id: user.patient_id,
      permissions: Array.from(user.permissions),
    },
  });
}
