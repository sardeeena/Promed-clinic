import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { loadAuthenticatedUserById } from '@/lib/auth/rbac';
import { consumeRateLimit, getClientIp, handleApiError, jsonNoStore } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

const LoginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(1).max(128),
  totpCode: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const allowed = await consumeRateLimit({
      key: `login:${ip}`,
      limit: 15,
      windowSeconds: 60,
    });
    if (!allowed) {
      return jsonNoStore(
        { error: 'Too many login attempts. Please wait a minute.' },
        { status: 429 }
      );
    }

    const parsed = LoginSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Valid email and password are required' }, { status: 400 });
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const supabase = await createSupabaseServerClient();
    const admin = getSupabaseAdminClient();

    const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: parsed.data.password,
    });

    if (signInErr || !signInData.user) {
      await recordAuditLog({
        userEmail: normalizedEmail,
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        summary: `Failed Supabase sign-in attempt for ${normalizedEmail}`,
        ipAddress: ip,
      });
      return jsonNoStore({ error: 'Invalid email or password' }, { status: 401 });
    }

    const profileUser = await loadAuthenticatedUserById(signInData.user.id);
    if (!profileUser) {
      await supabase.auth.signOut();
      await recordAuditLog({
        userEmail: normalizedEmail,
        action: 'LOGIN_BLOCKED_INACTIVE',
        entityType: 'auth',
        entityId: signInData.user.id,
        summary: `Blocked sign-in for inactive or unlinked account (${normalizedEmail}).`,
        ipAddress: ip,
      });
      return jsonNoStore(
        { error: 'Account is deactivated or not authorized for clinic access.' },
        { status: 403 }
      );
    }

    // Check Supabase Auth MFA factors & AAL requirement
    const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const { data: factorsData } = await supabase.auth.mfa.listFactors();
    const verifiedTotp = factorsData?.totp?.find((f) => f.status === 'verified') ?? null;

    let currentAal: 'aal1' | 'aal2' = aalData?.currentLevel === 'aal2' ? 'aal2' : 'aal1';
    if (verifiedTotp && currentAal !== 'aal2') {
      const code = parsed.data.totpCode?.replace(/\s+/g, '');
      if (!code) {
        return jsonNoStore(
          { error: 'MFA verification code required', mfaRequired: true },
          { status: 401 }
        );
      }

      const { error: mfaErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId: verifiedTotp.id,
        code,
      });

      if (mfaErr) {
        await recordAuditLog({
          user: profileUser,
          action: 'LOGIN_MFA_FAILED',
          entityType: 'auth',
          entityId: profileUser.id,
          summary: `Invalid MFA verification code for ${normalizedEmail}`,
          ipAddress: ip,
        });
        return jsonNoStore(
          { error: 'Invalid MFA verification code', mfaRequired: true },
          { status: 401 }
        );
      }
      currentAal = 'aal2';
    }

    await admin
      .from('profiles')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', profileUser.id);

    const jti = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
    await admin.from('user_sessions').insert({
      profile_id: profileUser.id,
      session_token_jti: jti,
      aal_level: currentAal,
      ip_address: ip,
      user_agent: (req.headers.get('user-agent') || '').slice(0, 240),
      expires_at: expiresAt,
    });

    await recordAuditLog({
      user: profileUser,
      action: 'LOGIN_SUCCESS',
      entityType: 'auth',
      entityId: profileUser.id,
      summary: `Signed in as ${profileUser.role_code} (${currentAal.toUpperCase()})`,
      ipAddress: ip,
    });

    return jsonNoStore({
      user: {
        id: profileUser.id,
        email: profileUser.email,
        full_name_en: profileUser.full_name_en,
        full_name_ar: profileUser.full_name_ar,
        role_code: profileUser.role_code,
        branch_id: profileUser.branch_id,
        doctor_id: profileUser.doctor_id,
        patient_id: profileUser.patient_id,
        mfa_enforced: profileUser.mfa_enforced,
        mfa_enabled: Boolean(verifiedTotp),
        aal: currentAal,
        permissions: Array.from(profileUser.permissions),
      },
    });
  } catch (err) {
    return handleApiError(err, 'Login failed');
  }
}
