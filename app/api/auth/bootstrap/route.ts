import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { ensureBaselineCatalogSeeded } from '@/lib/supabase/bootstrap-catalog';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadAuthenticatedUserById } from '@/lib/auth/rbac';
import { loadDefaultBranchId } from '@/lib/public-data';
import { consumeRateLimit, getClientIp, handleApiError, jsonNoStore } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

const BootstrapSchema = z.object({
  email: z.string().email().max(180),
  fullNameEn: z.string().min(2).max(120),
  fullNameAr: z.string().min(2).max(120),
  password: z.string().min(8).max(128),
});

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const allowed = await consumeRateLimit({
      key: `bootstrap:${ip}`,
      limit: 10,
      windowSeconds: 60,
    });
    if (!allowed) {
      return jsonNoStore({ error: 'Too many requests' }, { status: 429 });
    }

    const parsed = BootstrapSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore(
        { error: 'Invalid setup details', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdminClient();
    const { data: state } = await admin
      .from('app_bootstrap_state')
      .select('super_admin_claimed')
      .eq('id', 1)
      .maybeSingle();

    if (state?.super_admin_claimed) {
      return jsonNoStore(
        { error: 'Super Administrator bootstrap is permanently locked.' },
        { status: 409 }
      );
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    await ensureBaselineCatalogSeeded();
    const branchId = await loadDefaultBranchId(admin);

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password: parsed.data.password,
      email_confirm: true,
      app_metadata: { role_code: 'super_admin', branch_id: branchId, is_active: true },
      user_metadata: {
        full_name_en: parsed.data.fullNameEn.trim(),
        full_name_ar: parsed.data.fullNameAr.trim(),
      },
    });

    if (createErr || !created.user) {
      return jsonNoStore(
        { error: createErr?.message || 'Unable to create initial administrator account' },
        { status: 400 }
      );
    }

    const { error: claimErr } = await admin.rpc('claim_first_super_admin', {
      p_profile_id: created.user.id,
      p_branch_id: branchId,
      p_email: normalizedEmail,
      p_full_name_en: parsed.data.fullNameEn.trim(),
      p_full_name_ar: parsed.data.fullNameAr.trim(),
    });

    if (claimErr) {
      await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
      return jsonNoStore({ error: claimErr.message }, { status: 409 });
    }

    const supabase = await createSupabaseServerClient();
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: parsed.data.password,
    });
    if (signInErr) {
      return jsonNoStore({ error: signInErr.message }, { status: 401 });
    }

    const authUser = await loadAuthenticatedUserById(created.user.id, { aal: 'aal1', mfaVerified: false });
    if (!authUser) {
      return jsonNoStore({ error: 'Profile initialization failed' }, { status: 500 });
    }

    await recordAuditLog({
      user: authUser,
      action: 'ADMIN_BOOTSTRAP',
      entityType: 'profile',
      entityId: authUser.id,
      summary: 'Initial Super Administrator account claimed via one-time Supabase bootstrap.',
      ipAddress: ip,
    });

    return jsonNoStore({
      user: {
        id: authUser.id,
        email: authUser.email,
        full_name_en: authUser.full_name_en,
        full_name_ar: authUser.full_name_ar,
        role_code: authUser.role_code,
        branch_id: authUser.branch_id,
        doctor_id: authUser.doctor_id,
        patient_id: authUser.patient_id,
        mfa_enforced: authUser.mfa_enforced,
        mfa_enabled: false,
        permissions: Array.from(authUser.permissions),
      },
    });
  } catch (err) {
    return handleApiError(err, 'Bootstrap failed');
  }
}
