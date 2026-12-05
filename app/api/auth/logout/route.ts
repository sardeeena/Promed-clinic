import { NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest } from '@/lib/auth/rbac';
import { getClientIp, handleApiError, jsonNoStore } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req, { allowPartialMfa: true });
    const supabase = await createSupabaseServerClient();

    if (auth) {
      const admin = getSupabaseAdminClient();
      await admin
        .from('user_sessions')
        .update({ revoked_at: new Date().toISOString(), revoked_reason: 'user_logout' })
        .eq('profile_id', auth.user.id)
        .is('revoked_at', null);

      await recordAuditLog({
        user: auth.user,
        action: 'LOGOUT',
        entityType: 'auth',
        entityId: auth.user.id,
        summary: 'User signed out and revoked active session.',
        ipAddress: getClientIp(req),
      });
    }

    await supabase.auth.signOut({ scope: 'global' });
    return jsonNoStore({ ok: true });
  } catch (err) {
    return handleApiError(err, 'Logout failed');
  }
}
