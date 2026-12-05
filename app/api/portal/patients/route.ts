import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { findPotentialDuplicatePatients, normalizePhoneNumber } from '@/lib/domain/booking';
import { loadDefaultBranchId } from '@/lib/public-data';
import { recordAuditLog } from '@/lib/audit';
import { handleApiError, jsonNoStore } from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'patients:read')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const q = req.nextUrl.searchParams.get('q')?.trim() ?? '';
    const intlFilter = req.nextUrl.searchParams.get('international');

    const admin = getSupabaseAdminClient();
    let allowedPatientIds: string[] | null = null;

    if (auth.user.role_code === 'doctor' && auth.user.doctor_id) {
      const [{ data: appts }, { data: encs }, { data: labs }, { data: rxs }] = await Promise.all([
        admin.from('appointments').select('patient_id').eq('doctor_id', auth.user.doctor_id),
        admin.from('clinical_encounters').select('patient_id').eq('doctor_id', auth.user.doctor_id),
        admin.from('laboratory_orders').select('patient_id').eq('doctor_id', auth.user.doctor_id),
        admin.from('prescriptions').select('patient_id').eq('doctor_id', auth.user.doctor_id),
      ]);
      const idSet = new Set<string>();
      for (const rows of [appts, encs, labs, rxs]) {
        for (const r of rows ?? []) idSet.add(r.patient_id);
      }
      allowedPatientIds = Array.from(idSet);
      if (allowedPatientIds.length === 0) {
        return jsonNoStore({ patients: [] });
      }
    }

    let query = admin
      .from('patients')
      .select(
        'id, patient_number, full_name, full_name_ar, date_of_birth, gender, phone, email, nationality, preferred_language, is_international, created_at'
      )
      .is('archived_at', null)
      .order('created_at', { ascending: false })
      .limit(100);

    if (allowedPatientIds) {
      query = query.in('id', allowedPatientIds);
    }
    if (intlFilter === '1') {
      query = query.eq('is_international', true);
    }
    if (q) {
      const safe = q.replace(/[%_,]/g, ' ').trim();
      if (safe) {
        query = query.or(
          `full_name.ilike.%${safe}%,full_name_ar.ilike.%${safe}%,patient_number.ilike.%${safe}%,phone.ilike.%${safe}%,email.ilike.%${safe}%`
        );
      }
    }

    const { data: patients, error } = await query;
    if (error) {
      return jsonNoStore({ error: error.message }, { status: 500 });
    }
    return jsonNoStore({ patients: patients ?? [] });
  } catch (err) {
    return handleApiError(err, 'Unable to load patients');
  }
}

const CreatePatientSchema = z.object({
  fullName: z.string().min(2).max(140),
  fullNameAr: z.string().max(140).optional(),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['male', 'female', 'unspecified']).default('unspecified'),
  phone: z.string().min(6).max(30),
  email: z.string().email().max(180).optional().or(z.literal('')),
  nationalIdOrPassport: z.string().max(60).optional(),
  address: z.string().max(250).optional(),
  nationality: z.string().max(80).default('Egyptian'),
  preferredLanguage: z.enum(['ar', 'en']).default('ar'),
  emergencyContactName: z.string().max(120).optional(),
  emergencyContactPhone: z.string().max(30).optional(),
  isInternational: z.boolean().default(false),
  notes: z.string().max(500).optional(),
  confirmAllowDuplicate: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'patients:write')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const parsed = CreatePatientSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid patient data', issues: parsed.error.issues }, { status: 400 });
    }

    const d = parsed.data;
    const admin = getSupabaseAdminClient();
    const duplicates = await findPotentialDuplicatePatients(admin, {
      phone: d.phone,
      email: d.email,
      nationalIdOrPassport: d.nationalIdOrPassport,
    });

    if (duplicates.length > 0 && !d.confirmAllowDuplicate) {
      return jsonNoStore(
        {
          error: 'Potential duplicate patient record found.',
          duplicateMatches: duplicates,
        },
        { status: 409 }
      );
    }

    const branchId = auth.user.branch_id ?? (await loadDefaultBranchId(admin));
    const { count } = await admin.from('patients').select('id', { count: 'exact', head: true });
    const nextNum = (count ?? 0) + 1001;
    const patientNumber = `PRM-P-${String(nextNum).padStart(5, '0')}`;

    const { data: created, error: insertErr } = await admin
      .from('patients')
      .insert({
        patient_number: patientNumber,
        branch_id: branchId,
        full_name: d.fullName.trim(),
        full_name_ar: d.fullNameAr?.trim() || null,
        date_of_birth: d.dateOfBirth || null,
        gender: d.gender,
        phone: d.phone.trim(),
        phone_normalized: normalizePhoneNumber(d.phone),
        email: d.email?.trim() || null,
        national_id_or_passport: d.nationalIdOrPassport?.trim() || null,
        address: d.address?.trim() || null,
        nationality: d.nationality.trim(),
        preferred_language: d.preferredLanguage,
        emergency_contact_name: d.emergencyContactName?.trim() || null,
        emergency_contact_phone: d.emergencyContactPhone?.trim() || null,
        is_international: d.isInternational,
        notes: d.notes?.trim() || null,
        created_by: auth.user.id,
      })
      .select()
      .single();

    if (insertErr || !created) {
      return jsonNoStore({ error: insertErr?.message || 'Unable to register patient' }, { status: 500 });
    }

    await Promise.all([
      admin.from('patient_medical_histories').insert({
        patient_id: created.id,
        updated_by: auth.user.id,
      }),
      admin.from('patient_contacts').insert({
        patient_id: created.id,
        contact_type: 'mobile',
        contact_value: d.phone.trim(),
        normalized_value: normalizePhoneNumber(d.phone),
        is_primary: true,
      }),
      d.address?.trim()
        ? admin.from('patient_addresses').insert({
            patient_id: created.id,
            address_type: d.isInternational ? 'hotel_resort' : 'primary',
            street_or_hotel: d.address.trim(),
            is_primary: true,
          })
        : Promise.resolve(),
      d.emergencyContactName?.trim() && d.emergencyContactPhone?.trim()
        ? admin.from('patient_emergency_contacts').insert({
            patient_id: created.id,
            contact_name: d.emergencyContactName.trim(),
            phone: d.emergencyContactPhone.trim(),
            is_primary: true,
          })
        : Promise.resolve(),
    ]);

    await recordAuditLog({
      user: auth.user,
      action: 'PATIENT_CREATED',
      entityType: 'patient',
      entityId: created.id,
      summary: `Registered patient ${created.patient_number} (${created.full_name})`,
    });

    return jsonNoStore({ patient: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'Unable to register patient');
  }
}
