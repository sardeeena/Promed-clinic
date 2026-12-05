import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import {
  authenticateRequest,
  canDoctorAccessPatient,
  hasPermission,
} from '@/lib/auth/rbac';
import { normalizeHHMM, normalizePhoneNumber } from '@/lib/domain/booking';
import { recordAuditLog } from '@/lib/audit';
import { handleApiError, jsonNoStore } from '@/lib/security';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'patients:read')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const { id: patientId } = await context.params;
    if (!z.string().uuid().safeParse(patientId).success) {
      return jsonNoStore({ error: 'Invalid patient ID' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    if (auth.user.role_code === 'doctor' && !(await canDoctorAccessPatient(admin, auth.user, patientId))) {
      return jsonNoStore({ error: 'Access denied to unassigned patient record' }, { status: 403 });
    }

    const { data: patient } = await admin
      .from('patients')
      .select('*')
      .eq('id', patientId)
      .is('archived_at', null)
      .maybeSingle();

    if (!patient) return jsonNoStore({ error: 'Patient not found' }, { status: 404 });

    const canSeeEmr = hasPermission(auth.user, 'emr:read');
    const canSeeBilling = hasPermission(auth.user, 'billing:read');
    const canSeeInsurance = hasPermission(auth.user, 'insurance:read');
    const canSeeAttachments = hasPermission(auth.user, 'attachments:read');

    const [
      { data: apptRows },
      medHistRes,
      encRes,
      invRes,
      polRes,
      attRes,
    ] = await Promise.all([
      admin
        .from('appointments')
        .select('*, doctors!inner(display_name_en, display_name_ar), specialties!inner(name_en, name_ar)')
        .eq('patient_id', patientId)
        .order('appointment_date', { ascending: false })
        .order('start_time', { ascending: false }),
      canSeeEmr
        ? admin.from('patient_medical_histories').select('*').eq('patient_id', patientId).maybeSingle()
        : Promise.resolve({ data: null }),
      canSeeEmr
        ? admin
            .from('clinical_encounters')
            .select('*, doctors!inner(display_name_en, display_name_ar)')
            .eq('patient_id', patientId)
            .order('encounter_date', { ascending: false })
        : Promise.resolve({ data: [] }),
      canSeeBilling
        ? admin.from('invoices').select('*').eq('patient_id', patientId).order('issued_at', { ascending: false })
        : Promise.resolve({ data: [] }),
      canSeeInsurance
        ? admin
            .from('patient_insurance_policies')
            .select('*, insurance_providers!inner(name, approval_status)')
            .eq('patient_id', patientId)
        : Promise.resolve({ data: [] }),
      canSeeAttachments
        ? admin
            .from('medical_attachments')
            .select('id, category, original_filename, mime_type, size_bytes, created_at')
            .eq('patient_id', patientId)
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] }),
    ]);

    const appointments = (apptRows ?? []).map((a) => {
      const d = a.doctors as unknown as { display_name_en: string; display_name_ar: string };
      const s = a.specialties as unknown as { name_en: string; name_ar: string };
      return {
        ...a,
        start_time: normalizeHHMM(String(a.start_time)),
        end_time: normalizeHHMM(String(a.end_time)),
        doctor_en: d.display_name_en,
        doctor_ar: d.display_name_ar,
        specialty_en: s.name_en,
        specialty_ar: s.name_ar,
      };
    });

    const encounters = (encRes.data ?? []).map((e: Record<string, unknown>) => {
      const d = e.doctors as { display_name_en: string; display_name_ar: string };
      return {
        ...e,
        doctor_en: d.display_name_en,
        doctor_ar: d.display_name_ar,
      };
    });

    const policies = (polRes.data ?? []).map((pol: Record<string, unknown>) => {
      const ip = pol.insurance_providers as { name: string; approval_status: string };
      return {
        ...pol,
        provider_name: ip.name,
        provider_approval_status: ip.approval_status,
      };
    });

    await recordAuditLog({
      user: auth.user,
      action: 'PATIENT_RECORD_ACCESS',
      entityType: 'patient',
      entityId: patientId,
      summary: `Viewed patient record ${patient.patient_number} (${canSeeEmr ? 'with clinical summary' : 'demographics/operational'})`,
    });

    return jsonNoStore({
      patient,
      appointments,
      medicalHistory: medHistRes.data ?? null,
      encounters,
      invoices: invRes.data ?? [],
      policies,
      attachments: attRes.data ?? [],
      canSeeEmr,
    });
  } catch (err) {
    return handleApiError(err, 'Unable to load patient record');
  }
}

const UpdatePatientSchema = z.object({
  fullName: z.string().min(2).max(140).optional(),
  fullNameAr: z.string().max(140).optional(),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['male', 'female', 'unspecified']).optional(),
  phone: z.string().min(6).max(30).optional(),
  email: z.string().email().max(180).optional().or(z.literal('')),
  address: z.string().max(250).optional(),
  nationality: z.string().max(80).optional(),
  preferredLanguage: z.enum(['ar', 'en']).optional(),
  emergencyContactName: z.string().max(120).optional(),
  emergencyContactPhone: z.string().max(30).optional(),
  isInternational: z.boolean().optional(),
  notes: z.string().max(500).optional(),
  medicalHistory: z
    .object({
      bloodType: z.string().max(10).optional(),
      allergies: z.string().max(500).optional(),
      chronicConditions: z.string().max(500).optional(),
      currentMedications: z.string().max(500).optional(),
      pastSurgeries: z.string().max(500).optional(),
      familyHistory: z.string().max(500).optional(),
    })
    .optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'patients:write') && !hasPermission(auth.user, 'emr:write')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const { id: patientId } = await context.params;
    if (!z.string().uuid().safeParse(patientId).success) {
      return jsonNoStore({ error: 'Invalid patient ID' }, { status: 400 });
    }

    const parsed = UpdatePatientSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid input', issues: parsed.error.issues }, { status: 400 });
    }

    const d = parsed.data;
    if (d.medicalHistory && !hasPermission(auth.user, 'emr:write')) {
      return jsonNoStore({ error: 'Clinical permissions required to edit medical history.' }, { status: 403 });
    }

    const admin = getSupabaseAdminClient();
    if (auth.user.role_code === 'doctor' && !(await canDoctorAccessPatient(admin, auth.user, patientId))) {
      return jsonNoStore({ error: 'Access denied to unassigned patient record' }, { status: 403 });
    }

    if (hasPermission(auth.user, 'patients:write')) {
      const { data: existing } = await admin.from('patients').select('id, phone').eq('id', patientId).maybeSingle();
      if (!existing) return jsonNoStore({ error: 'Not found' }, { status: 404 });

      const updates: Record<string, unknown> = {};
      if (d.fullName !== undefined) updates.full_name = d.fullName.trim();
      if (d.fullNameAr !== undefined) updates.full_name_ar = d.fullNameAr.trim() || null;
      if (d.dateOfBirth !== undefined) updates.date_of_birth = d.dateOfBirth || null;
      if (d.gender !== undefined) updates.gender = d.gender;
      if (d.phone !== undefined) {
        updates.phone = d.phone.trim();
        updates.phone_normalized = normalizePhoneNumber(d.phone);
      }
      if (d.email !== undefined) updates.email = d.email.trim() || null;
      if (d.address !== undefined) updates.address = d.address.trim() || null;
      if (d.nationality !== undefined) updates.nationality = d.nationality.trim();
      if (d.preferredLanguage !== undefined) updates.preferred_language = d.preferredLanguage;
      if (d.emergencyContactName !== undefined) updates.emergency_contact_name = d.emergencyContactName.trim() || null;
      if (d.emergencyContactPhone !== undefined) updates.emergency_contact_phone = d.emergencyContactPhone.trim() || null;
      if (d.isInternational !== undefined) updates.is_international = d.isInternational;
      if (d.notes !== undefined) updates.notes = d.notes.trim() || null;

      if (Object.keys(updates).length > 0) {
        const { error: updErr } = await admin.from('patients').update(updates).eq('id', patientId);
        if (updErr) return jsonNoStore({ error: updErr.message }, { status: 500 });
      }
    }

    if (d.medicalHistory && hasPermission(auth.user, 'emr:write')) {
      const mh = d.medicalHistory;
      const { error: mhErr } = await admin.from('patient_medical_histories').upsert(
        {
          patient_id: patientId,
          blood_type: mh.bloodType ?? null,
          allergies: mh.allergies ?? '',
          chronic_conditions: mh.chronicConditions ?? '',
          current_medications: mh.currentMedications ?? '',
          past_surgeries: mh.pastSurgeries ?? '',
          family_history: mh.familyHistory ?? '',
          updated_by: auth.user.id,
        },
        { onConflict: 'patient_id' }
      );
      if (mhErr) return jsonNoStore({ error: mhErr.message }, { status: 500 });
    }

    await recordAuditLog({
      user: auth.user,
      action: 'PATIENT_UPDATED',
      entityType: 'patient',
      entityId: patientId,
      summary: `Updated patient ${patientId} profile${d.medicalHistory ? ' & clinical history' : ''}`,
    });

    return jsonNoStore({ ok: true });
  } catch (err) {
    return handleApiError(err, 'Unable to update patient record');
  }
}
