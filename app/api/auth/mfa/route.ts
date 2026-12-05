import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/connection';
import { authenticateRequest } from '@/lib/auth/rbac';
import { generateTotpSecret, verifyTotpCode } from '@/lib/auth/crypto';
import { recordAuditLog } from '@/lib/audit';

const MfaActionSchema = z.object({
  action: z.enum(['setup', 'enable', 'disable']),
  totpCode: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = MfaActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

  if (parsed.data.action === 'setup') {
    const secret = generateTotpSecret();
    db.prepare('UPDATE users SET mfa_secret = ?, mfa_enabled = 0 WHERE id = ?').run(secret, user.id);
    const otpauthUrl = `otpauth://totp/PromedClinics:${encodeURIComponent(user.email)}?secret=${secret}&issuer=PromedClinics`;
    return NextResponse.json({ secret, otpauthUrl });
  }

  const row = db.prepare('SELECT mfa_secret FROM users WHERE id = ?').get(user.id) as {
    mfa_secret: string | null;
  };

  if (parsed.data.action === 'enable') {
    if (!row?.mfa_secret || !parsed.data.totpCode || !verifyTotpCode(row.mfa_secret, parsed.data.totpCode)) {
      return NextResponse.json({ error: 'Invalid verification code' }, { status: 400 });
    }
    db.prepare('UPDATE users SET mfa_enabled = 1 WHERE id = ?').run(user.id);
    recordAuditLog(db, {
      user,
      action: 'MFA_ENABLED',
      entityType: 'user',
      entityId: user.id,
      summary: 'Two-factor TOTP MFA enabled on account.',
    });
    return NextResponse.json({ mfaEnabled: true });
  }

  db.prepare('UPDATE users SET mfa_enabled = 0, mfa_secret = NULL WHERE id = ?').run(user.id);
  recordAuditLog(db, {
    user,
    action: 'MFA_DISABLED',
    entityType: 'user',
    entityId: user.id,
    summary: 'Two-factor TOTP MFA disabled on account.',
  });
  return NextResponse.json({ mfaEnabled: false });
}
