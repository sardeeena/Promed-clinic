import { NextRequest } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest } from '@/lib/auth/rbac';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { handleApiError, jsonNoStore } from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    const admin = getSupabaseAdminClient();
    const { data: bootstrapRow } = await admin
      .from('app_bootstrap_state')
      .select('super_admin_claimed')
      .eq('id', 1)
      .maybeSingle();

    const needsBootstrap = !bootstrapRow?.super_admin_claimed;

    // Inspect session (including partial AAL1 so client knows whether MFA challenge is pending)
    const partial = await authenticateRequest(req, { allowPartialMfa: true });
    if (!partial) {
      return jsonNoStore({
        needsBootstrap,
        hasEnvPasscode: false,
        mfaChallengeRequired: false,
        user: null,
      });
    }

    const supabase = await createSupabaseServerClient();
    const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const mfaChallengeRequired =
      aalData?.nextLevel === 'aal2' && aalData?.currentLevel !== 'aal2';

    const { data: factorsData } = await supabase.auth.mfa.listFactors();
    const hasVerifiedMfa = Boolean(
      factorsData?.totp?.some((f) => f.status === 'verified')
    );

    if (mfaChallengeRequired) {
      return jsonNoStore({
        needsBootstrap,
        hasEnvPasscode: false,
        mfaChallengeRequired: true,
        pendingEmail: partial.user.email,
        user: null,
      });
    }

    return jsonNoStore({
      needsBootstrap,
      hasEnvPasscode: false,
      mfaChallengeRequired: false,
      user: {
        id: partial.user.id,
        email: partial.user.email,
        full_name_en: partial.user.full_name_en,
        full_name_ar: partial.user.full_name_ar,
        role_code: partial.user.role_code,
        branch_id: partial.user.branch_id,
        doctor_id: partial.user.doctor_id,
        patient_id: partial.user.patient_id,
        mfa_enforced: partial.user.mfa_enforced,
        mfa_enabled: hasVerifiedMfa,
        aal: partial.user.aal,
        permissions: Array.from(partial.user.permissions),
      },
    });
  } catch (err) {
    return handleApiError(err, 'Unable to read authentication status');
  }
}
