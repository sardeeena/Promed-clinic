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
  fullName: z.string().min(2).max(140),
  phone: z.string().min(7).max(30),
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  preferredLanguage: z.enum(['ar', 'en']).default('ar'),
});

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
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
        { error: 'Invalid registration data', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdminClient();
    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const normPhone = normalizePhoneNumber(parsed.data.phone);
    const cleanName = parsed.data.fullName.trim();
    const cleanPhone = parsed.data.phone.trim();

    const { data: existingProf } = await admin
      .from('profiles')
      .select('id')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (existingProf) {
      return jsonNoStore({ error: 'An account with this email already exists.' }, { status: 409 });
    }

    const branchId = await loadDefaultBranchId(admin);
    const { data: roleRow } = await admin
      .from('roles')
      .select('id')
      .eq('code', 'patient')
      .single();

    if (!roleRow) {
      return jsonNoStore({ error: 'Patient role is not seeded.' }, { status: 500 });
    }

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

    try {
      await admin.from('profiles').insert({
        id: userId,
        branch_id: branchId,
        email: normalizedEmail,
        full_name_en: cleanName,
        full_name_ar: cleanName,
        phone: cleanPhone,
        preferred_language: parsed.data.preferredLanguage,
        is_active: true,
        mfa_enforced: false,
      });

      await admin.from('patient_profiles').insert({
        profile_id: userId,
        preferred_language: parsed.data.preferredLanguage,
      });

      await admin.from('user_roles').insert({
        profile_id: userId,
        role_id: roleRow.id,
        branch_id: branchId,
        is_primary: true,
      });

      // Link existing unlinked patient record matching normalized phone, else create new record
      const { data: existingPatient } = await admin
        .from('patients')
        .select('id, email')
        .eq('phone_normalized', normPhone)
        .is('profile_id', null)
        .is('archived_at', null)
        .limit(1)
        .maybeSingle();

      let patientId: string;
      if (existingPatient) {
        await admin
          .from('patients')
          .update({
            profile_id: userId,
            email: existingPatient.email || normalizedEmail,
          })
          .eq('id', existingPatient.id);
        patientId = existingPatient.id;
      } else {
        const suffix = userId.slice(0, 8).toUpperCase();
        const { data: newPat, error: patErr } = await admin
          .from('patients')
          .insert({
            patient_number: `PRM-P-${suffix}`,
            profile_id: userId,
            branch_id: branchId,
            full_name: cleanName,
            phone: cleanPhone,
            phone_normalized: normPhone,
            email: normalizedEmail,
            preferred_language: parsed.data.preferredLanguage,
            created_by: userId,
          })
          .select('id')
          .single();

        if (patErr || !newPat) {
          throw new Error(patErr?.message || 'Failed to create patient record');
        }
        patientId = newPat.id;

        await admin.from('patient_medical_histories').insert({ patient_id: patientId });
      }

      await admin.from('patient_consents').insert({
        patient_id: patientId,
        consent_type: 'portal_access',
        consent_version: 'v1',
        granted: true,
        captured_by: userId,
        ip_address: ip,
      });

      const supabase = await createSupabaseServerClient();
      await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: parsed.data.password,
      });

      const authUser = await loadAuthenticatedUserById(userId);
      await recordAuditLog({
        user: authUser,
        action: 'PATIENT_PORTAL_REGISTER',
        entityType: 'patient',
        entityId: patientId,
        summary: `Patient portal account registered (${normalizedEmail}).`,
        ipAddress: ip,
      });

      return jsonNoStore({
        user: authUser
          ? {
              id: authUser.id,
              email: authUser.email,
              full_name_en: authUser.full_name_en,
              full_name_ar: authUser.full_name_ar,
              role_code: authUser.role_code,
              branch_id: authUser.branch_id,
              patient_id: authUser.patient_id,
              permissions: Array.from(authUser.permissions),
            }
          : null,
      });
    } catch (innerErr) {
      await admin.auth.admin.deleteUser(userId).catch(() => {});
      throw innerErr;
    }
  } catch (err) {
    return handleApiError(err, 'Registration failed');
  }
}
