import { NextRequest } from 'next/server';
import { z } from 'zod';
import { authenticateRequest } from '@/lib/auth/rbac';
import { handleApiError, jsonNoStore } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

const MfaActionSchema = z.object({
  action: z.enum(['setup', 'enable', 'disable']),
  factorId: z.string().uuid().optional(),
  totpCode: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req, { allowPartialMfa: true });
    if (!auth) {
      return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    }

    const parsed = MfaActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid MFA request' }, { status: 400 });
    }

    const { supabase, user } = auth;

    if (parsed.data.action === 'setup') {
      // Remove any previous unverified TOTP factors cleanly before enrolling a fresh factor
      const { data: existing } = await supabase.auth.mfa.listFactors();
      for (const factor of existing?.all ?? []) {
        if (factor.factor_type === 'totp' && factor.status === 'unverified') {
          await supabase.auth.mfa.unenroll({ factorId: factor.id }).catch(() => {});
        }
      }

      const { data: enrolled, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Promed Clinics Authenticator',
      });

      if (error || !enrolled) {
        return jsonNoStore({ error: error?.message || 'Unable to enroll TOTP factor' }, { status: 400 });
      }

      return jsonNoStore({
        factorId: enrolled.id,
        secret: enrolled.totp.secret,
        otpauthUrl: enrolled.totp.uri,
        qrCode: enrolled.totp.qr_code,
      });
    }

    if (parsed.data.action === 'enable') {
      const code = parsed.data.totpCode?.replace(/\s+/g, '');
      if (!code || code.length !== 6) {
        return jsonNoStore({ error: '6-digit verification code is required' }, { status: 400 });
      }

      let factorId = parsed.data.factorId;
      if (!factorId) {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        factorId = factors?.all?.find(
          (factor) => factor.factor_type === 'totp' && factor.status === 'unverified'
        )?.id;
      }

      if (!factorId) {
        return jsonNoStore({ error: 'No pending MFA factor found. Start setup first.' }, { status: 400 });
      }

      const { error: verifyErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code,
      });

      if (verifyErr) {
        return jsonNoStore({ error: verifyErr.message || 'Invalid verification code' }, { status: 400 });
      }

      await recordAuditLog({
        user,
        action: 'MFA_ENABLED',
        entityType: 'profile',
        entityId: user.id,
        summary: 'Two-factor TOTP MFA enrolled and verified via Supabase Auth.',
      });

      return jsonNoStore({ mfaEnabled: true, factorId });
    }

    // Disable: unenroll verified TOTP factor (only when already authenticated at AAL2)
    if (user.aal !== 'aal2') {
      return jsonNoStore(
        { error: 'Please verify your current MFA code before modifying MFA factors.' },
        { status: 403 }
      );
    }

    const { data: factors } = await supabase.auth.mfa.listFactors();
    const targetFactorId =
      parsed.data.factorId || factors?.totp?.find((f) => f.status === 'verified')?.id;

    if (targetFactorId) {
      const { error: unenrollErr } = await supabase.auth.mfa.unenroll({ factorId: targetFactorId });
      if (unenrollErr) {
        return jsonNoStore({ error: unenrollErr.message }, { status: 400 });
      }
    }

    await recordAuditLog({
      user,
      action: 'MFA_DISABLED',
      entityType: 'profile',
      entityId: user.id,
      summary: 'Two-factor TOTP MFA factor unenrolled.',
    });

    return jsonNoStore({ mfaEnabled: false });
  } catch (err) {
    return handleApiError(err, 'MFA operation failed');
  }
}
