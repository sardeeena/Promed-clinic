import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadAuthenticatedUserById } from '@/lib/auth/rbac';
import { loadDefaultBranchId } from '@/lib/public-data';
import { normalizePhoneNumber } from '@/lib/domain/booking';
import { consumeRateLimit, getClientIp, handleApiError, jsonNoStore } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

const RegisterPatientSchema = z.object({
  fullName: z.string().trim().min(2).max(140),
  phone: z.string().trim().min(7).max(30),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  preferredLanguage: z.enum(['ar', 'en']).default('ar'),
  portalTermsAccepted: z.literal(true),
});

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const auditIp = ip === 'unknown' ? null : ip;
    const allowed = await consumeRateLimit({
      key: `reg_patient:${ip}`,
      limit: 10,
      windowSeconds: 60,
    });
    if (!allowed) {
      return jsonNoStore({ error: 'Too many requests' }, { status: 429 });
    }

    const parsed = RegisterPatientSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore(
        { error: 'Invalid registration data. Accept the Patient Portal Terms and Privacy Policy to continue.' },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdminClient();
    const normalizedEmail = parsed.data.email.toLowerCase();
    const normPhone = normalizePhoneNumber(parsed.data.phone);
    const cleanName = parsed.data.fullName;
    const cleanPhone = parsed.data.phone;

    if (!normPhone || normPhone.length < 7) {
      return jsonNoStore({ error: 'Enter a valid phone number.' }, { status: 400 });
    }

    const branchId = await loadDefaultBranchId(admin);
    const { data: created, error: authErr } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password: parsed.data.password,
      email_confirm: true,
      app_metadata: { role_code: 'patient', branch_id: branchId, is_active: true },
      user_metadata: { full_name_en: cleanName, full_name_ar: cleanName },
    });

    if (authErr || !created.user) {
      const status = authErr?.message?.toLowerCase().includes('already') ? 409 : 400;
      return jsonNoStore(
        { error: authErr?.message || 'Unable to register patient account' },
        { status }
      );
    }

    const userId = created.user.id;
    const { data: patientId, error: registrationError } = await admin.rpc(
      'register_patient_portal_account',
      {
        p_profile_id: userId,
        p_branch_id: branchId,
        p_email: normalizedEmail,
        p_full_name: cleanName,
        p_phone: cleanPhone,
        p_phone_normalized: normPhone,
        p_preferred_language: parsed.data.preferredLanguage,
        p_ip_address: auditIp,
      }
    );

    if (registrationError || !patientId) {
      // The RPC is transactional: no partial profile/patient rows survive a failure.
      await admin.auth.admin.deleteUser(userId).catch(() => {});
      throw new Error(registrationError?.message || 'Patient registration transaction failed');
    }

    const supabase = await createSupabaseServerClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: parsed.data.password,
    });
    if (signInError) {
      return jsonNoStore(
        { error: 'Your account was created, but automatic sign-in failed. Please sign in using your new credentials.' },
        { status: 503 }
      );
    }

    const authUser = await loadAuthenticatedUserById(userId);
    if (!authUser || authUser.patient_id !== patientId) {
      return jsonNoStore(
        { error: 'Your account was created, but the patient portal profile could not be loaded. Please contact the clinic.' },
        { status: 500 }
      );
    }

    await recordAuditLog({
      user: authUser,
      action: 'PATIENT_PORTAL_REGISTER',
      entityType: 'patient',
      entityId: patientId,
      summary: 'Patient portal account registered with explicit portal terms acceptance.',
      ipAddress: auditIp,
    });

    return jsonNoStore({
      user: {
        id: authUser.id,
        email: authUser.email,
        full_name_en: authUser.full_name_en,
        full_name_ar: authUser.full_name_ar,
        role_code: authUser.role_code,
        branch_id: authUser.branch_id,
        patient_id: authUser.patient_id,
        permissions: Array.from(authUser.permissions),
      },
    });
  } catch (err) {
    return handleApiError(err, 'Registration failed');
  }
}
