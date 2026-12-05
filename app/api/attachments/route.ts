import { NextRequest } from 'next/server';
import {
  authenticateRequest,
  canDoctorAccessPatient,
  hasPermission,
} from '@/lib/auth/rbac';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { uploadPrivateMedicalAttachment, type AttachmentCategory } from '@/lib/storage';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  handleApiError,
  jsonNoStore,
} from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

const ALLOWED_CATEGORIES = new Set<AttachmentCategory>([
  'clinical_report',
  'lab_result',
  'imaging',
  'insurance_card',
  'passport_id',
  'gop_document',
  'prescription',
  'other',
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATIENT_UPLOAD_CATEGORIES: AttachmentCategory[] = [
  'insurance_card',
  'passport_id',
  'clinical_report',
  'lab_result',
  'other',
];
const STAFF_ADMIN_UPLOAD_CATEGORIES: AttachmentCategory[] = [
  'insurance_card',
  'passport_id',
  'gop_document',
  'other',
];
const DOCTOR_UPLOAD_CATEGORIES: AttachmentCategory[] = [
  'clinical_report',
  'lab_result',
  'imaging',
  'prescription',
  'other',
];

function parseOptionalUuid(value: FormDataEntryValue | null, field: string): string | null {
  if (value === null || value === '') return null;
  const raw = String(value).trim();
  if (!UUID_REGEX.test(raw)) throw new Error(`Invalid ${field}`);
  return raw;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) {
      return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    }

    const { supabase, user } = auth;
    const isSelfPatient = user.role_code === 'patient' && Boolean(user.patient_id);
    if (!isSelfPatient && !hasPermission(user, 'attachments:write')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const contentLength = Number(req.headers.get('content-length') || 0);
    if (contentLength > MAX_ATTACHMENT_BYTES + 64 * 1024) {
      return jsonNoStore({ error: 'File exceeds the 10 MiB upload limit.' }, { status: 413 });
    }

    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return jsonNoStore({ error: 'Multipart form data required' }, { status: 400 });
    }

    const file = formData.get('file');
    const patientIdRaw = String(formData.get('patientId') || (isSelfPatient ? user.patient_id : '')).trim();
    const category = String(formData.get('category') || 'other') as AttachmentCategory;

    if (!(file instanceof File) || !UUID_REGEX.test(patientIdRaw) || !ALLOWED_CATEGORIES.has(category)) {
      return jsonNoStore({ error: 'Invalid upload parameters' }, { status: 400 });
    }
    if (file.size < 1 || file.size > MAX_ATTACHMENT_BYTES) {
      return jsonNoStore({ error: 'File size must be between 1 byte and 10 MiB.' }, { status: 413 });
    }
    if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(file.type.trim().toLowerCase())) {
      return jsonNoStore({ error: 'Unsupported file type. Allowed formats: PDF, JPEG, PNG, WEBP.' }, { status: 415 });
    }

    if (isSelfPatient) {
      if (patientIdRaw !== user.patient_id) {
        return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      }
      if (!PATIENT_UPLOAD_CATEGORIES.includes(category)) {
        return jsonNoStore({ error: 'Category not allowed for self upload' }, { status: 403 });
      }
    } else if (user.role_code === 'doctor') {
      if (!DOCTOR_UPLOAD_CATEGORIES.includes(category)) {
        return jsonNoStore({ error: 'Doctors may upload clinical documents only.' }, { status: 403 });
      }
      const assigned = await canDoctorAccessPatient(supabase, user, patientIdRaw);
      if (!assigned) {
        return jsonNoStore({ error: 'Doctor is not assigned to this patient' }, { status: 403 });
      }
    } else if (['receptionist', 'insurance_coordinator'].includes(user.role_code)) {
      if (!STAFF_ADMIN_UPLOAD_CATEGORIES.includes(category)) {
        return jsonNoStore({ error: 'This role may upload administrative and insurance documents only.' }, { status: 403 });
      }
    } else if (user.role_code !== 'super_admin') {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const admin = getSupabaseAdminClient();
    const { data: patient, error: patientErr } = await admin
      .from('patients')
      .select('id, branch_id')
      .eq('id', patientIdRaw)
      .is('archived_at', null)
      .maybeSingle();

    if (patientErr) throw new Error(`Unable to validate patient upload target: ${patientErr.message}`);
    if (!patient) return jsonNoStore({ error: 'Patient not found' }, { status: 404 });
    if (user.role_code !== 'super_admin' && patient.branch_id !== user.branch_id) {
      return jsonNoStore({ error: 'Patient belongs to a different clinic branch.' }, { status: 403 });
    }

    const encounterId = parseOptionalUuid(formData.get('encounterId'), 'encounter ID');
    const labOrderId = parseOptionalUuid(formData.get('labOrderId'), 'laboratory order ID');
    const claimId = parseOptionalUuid(formData.get('claimId'), 'claim ID');

    if (encounterId && labOrderId) {
      return jsonNoStore({ error: 'An upload cannot be linked to both an encounter and a laboratory order.' }, { status: 400 });
    }
    if (encounterId) {
      if (!['doctor', 'super_admin'].includes(user.role_code) ||
          !['clinical_report', 'imaging', 'prescription'].includes(category)) {
        return jsonNoStore({ error: 'Only an authorized clinician may link this document to an encounter.' }, { status: 403 });
      }
      const { data: encounter, error } = await admin
        .from('clinical_encounters')
        .select('id')
        .eq('id', encounterId)
        .eq('patient_id', patientIdRaw)
        .maybeSingle();
      if (error) throw new Error(`Unable to validate encounter link: ${error.message}`);
      if (!encounter) return jsonNoStore({ error: 'Encounter does not belong to this patient.' }, { status: 400 });
    }
    if (labOrderId) {
      if (!['doctor', 'super_admin'].includes(user.role_code) || category !== 'lab_result') {
        return jsonNoStore({ error: 'Only an authorized clinician may link a lab result to a laboratory order.' }, { status: 403 });
      }
      const { data: labOrder, error } = await admin
        .from('laboratory_orders')
        .select('id')
        .eq('id', labOrderId)
        .eq('patient_id', patientIdRaw)
        .maybeSingle();
      if (error) throw new Error(`Unable to validate laboratory order link: ${error.message}`);
      if (!labOrder) return jsonNoStore({ error: 'Laboratory order does not belong to this patient.' }, { status: 400 });
    }
    if (claimId) {
      if (!['insurance_coordinator', 'super_admin'].includes(user.role_code) ||
          !['insurance_card', 'passport_id', 'gop_document'].includes(category)) {
        return jsonNoStore({ error: 'Only the insurance team may link insurance documents to a claim.' }, { status: 403 });
      }
      const { data: claim, error } = await admin
        .from('insurance_claims')
        .select('id')
        .eq('id', claimId)
        .eq('patient_id', patientIdRaw)
        .maybeSingle();
      if (error) throw new Error(`Unable to validate claim link: ${error.message}`);
      if (!claim) return jsonNoStore({ error: 'Claim does not belong to this patient.' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const saved = await uploadPrivateMedicalAttachment({
      patientId: patientIdRaw,
      encounterId,
      labOrderId,
      claimId,
      category,
      originalFilename: file.name,
      mimeType: file.type,
      buffer,
      uploadedByProfileId: user.id,
    });

    await recordAuditLog({
      user,
      action: 'MEDICAL_ATTACHMENT_UPLOADED',
      entityType: 'medical_attachment',
      entityId: saved.id,
      summary: `Uploaded ${category} (${saved.original_filename}) into private bucket ${saved.bucket_id}`,
    });

    return jsonNoStore(
      {
        attachmentId: saved.id,
        originalFilename: saved.original_filename,
        category: saved.category,
        sizeBytes: saved.size_bytes,
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'File upload failed';
    if (msg.includes('File') || msg.includes('Unsupported') || msg.includes('Invalid')) {
      return jsonNoStore({ error: msg }, { status: 400 });
    }
    return handleApiError(err, 'File upload failed');
  }
}
