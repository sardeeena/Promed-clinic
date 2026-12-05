import { NextRequest } from 'next/server';
import {
  authenticateRequest,
  canDoctorAccessPatient,
  hasPermission,
} from '@/lib/auth/rbac';
import { uploadPrivateMedicalAttachment, type AttachmentCategory } from '@/lib/storage';
import { handleApiError, jsonNoStore } from '@/lib/security';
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

    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return jsonNoStore({ error: 'Multipart form data required' }, { status: 400 });
    }

    const file = formData.get('file');
    const patientIdRaw = String(formData.get('patientId') || (isSelfPatient ? user.patient_id : '')).trim();
    const category = String(formData.get('category') || 'other') as AttachmentCategory;
    const encounterIdRaw = formData.get('encounterId') ? String(formData.get('encounterId')).trim() : null;
    const labOrderIdRaw = formData.get('labOrderId') ? String(formData.get('labOrderId')).trim() : null;
    const claimIdRaw = formData.get('claimId') ? String(formData.get('claimId')).trim() : null;

    if (!(file instanceof File) || !UUID_REGEX.test(patientIdRaw) || !ALLOWED_CATEGORIES.has(category)) {
      return jsonNoStore({ error: 'Invalid upload parameters' }, { status: 400 });
    }

    if (isSelfPatient) {
      if (patientIdRaw !== user.patient_id) {
        return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      }
      if (!['insurance_card', 'passport_id', 'clinical_report', 'lab_result', 'other'].includes(category)) {
        return jsonNoStore({ error: 'Category not allowed for self upload' }, { status: 403 });
      }
    } else if (user.role_code === 'doctor') {
      const assigned = await canDoctorAccessPatient(supabase, user, patientIdRaw);
      if (!assigned) {
        return jsonNoStore({ error: 'Doctor is not assigned to this patient' }, { status: 403 });
      }
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const saved = await uploadPrivateMedicalAttachment({
      patientId: patientIdRaw,
      encounterId: encounterIdRaw && UUID_REGEX.test(encounterIdRaw) ? encounterIdRaw : null,
      labOrderId: labOrderIdRaw && UUID_REGEX.test(labOrderIdRaw) ? labOrderIdRaw : null,
      claimId: claimIdRaw && UUID_REGEX.test(claimIdRaw) ? claimIdRaw : null,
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
