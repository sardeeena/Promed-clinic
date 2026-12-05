import crypto from 'node:crypto';
import { getSupabaseAdminClient } from './supabase/admin';
import { buildSafeStoragePath, validateAttachmentUpload } from './security';

export type AttachmentCategory =
  | 'insurance_card'
  | 'passport_id'
  | 'clinical_report'
  | 'lab_result'
  | 'prescription'
  | 'imaging'
  | 'gop_document'
  | 'other';

export type PrivateBucketId =
  | 'medical-records'
  | 'prescriptions'
  | 'lab-reports'
  | 'insurance-docs'
  | 'clinical-attachments';

export function resolveBucketForCategory(category: AttachmentCategory): PrivateBucketId {
  switch (category) {
    case 'prescription':
      return 'prescriptions';
    case 'lab_result':
      return 'lab-reports';
    case 'insurance_card':
    case 'passport_id':
    case 'gop_document':
      return 'insurance-docs';
    case 'clinical_report':
    case 'imaging':
      return 'medical-records';
    default:
      return 'clinical-attachments';
  }
}

async function cleanupFailedAttachment(
  admin: ReturnType<typeof getSupabaseAdminClient>,
  bucketId: PrivateBucketId,
  objectPath: string,
  attachmentId: string,
  removeDocumentMetadata: boolean
): Promise<void> {
  const cleanupResults = await Promise.all([
    removeDocumentMetadata
      ? admin.from('document_metadata').delete().eq('attachment_id', attachmentId)
      : Promise.resolve({ error: null }),
    admin.from('medical_attachments').update({
      deleted_at: new Date().toISOString(),
      deleted_by: null,
    }).eq('id', attachmentId).is('deleted_at', null),
    admin.storage.from(bucketId).remove([objectPath]),
  ]);

  const failures = cleanupResults
    .map((result) => result.error?.message)
    .filter((message): message is string => Boolean(message));
  if (failures.length > 0) {
    console.error('Attachment rollback was incomplete:', failures.join('; '));
  }
}

export async function uploadPrivateMedicalAttachment(input: {
  patientId: string;
  encounterId?: string | null;
  labOrderId?: string | null;
  claimId?: string | null;
  category: AttachmentCategory;
  originalFilename: string;
  mimeType: string;
  buffer: Buffer;
  uploadedByProfileId: string;
  notes?: string | null;
  language?: 'ar' | 'en' | 'other';
}) {
  const { verifiedMimeType, safeFilename, sha256Hash } = validateAttachmentUpload({
    buffer: input.buffer,
    declaredMimeType: input.mimeType,
    originalFilename: input.originalFilename,
  });

  const attachmentId = crypto.randomUUID();
  const bucketId = resolveBucketForCategory(input.category);
  const objectPath = buildSafeStoragePath({
    patientId: input.patientId,
    category: input.category,
    attachmentId,
    safeFilename,
  });

  const admin = getSupabaseAdminClient();
  const { error: uploadError } = await admin.storage
    .from(bucketId)
    .upload(objectPath, input.buffer, {
      contentType: verifiedMimeType,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Private storage upload failed: ${uploadError.message}`);
  }

  const { data: row, error: dbErr } = await admin
    .from('medical_attachments')
    .insert({
      id: attachmentId,
      patient_id: input.patientId,
      encounter_id: input.encounterId ?? null,
      lab_order_id: input.labOrderId ?? null,
      category: input.category,
      bucket_id: bucketId,
      object_path: objectPath,
      original_filename: safeFilename,
      mime_type: verifiedMimeType,
      size_bytes: input.buffer.length,
      sha256_hash: sha256Hash,
      scan_status: 'validated_mime_magic',
      uploaded_by: input.uploadedByProfileId,
    })
    .select('id, bucket_id, object_path, original_filename, mime_type, size_bytes, category, created_at')
    .single();

  if (dbErr) {
    await admin.storage.from(bucketId).remove([objectPath]);
    throw new Error(`Failed to persist attachment metadata: ${dbErr.message}`);
  }

  const { error: documentMetadataError } = await admin.from('document_metadata').insert({
    attachment_id: attachmentId,
    language: input.language ?? 'ar',
    confidentiality_level: ['insurance_card', 'passport_id', 'gop_document', 'other'].includes(input.category)
      ? 'standard'
      : 'restricted',
    notes: input.notes ?? null,
  });

  if (documentMetadataError) {
    await cleanupFailedAttachment(admin, bucketId, objectPath, attachmentId, false);
    throw new Error(`Failed to persist document metadata: ${documentMetadataError.message}`);
  }

  if (input.claimId) {
    const { error: claimDocumentError } = await admin.from('claim_documents').insert({
      claim_id: input.claimId,
      attachment_id: attachmentId,
      document_type: input.category,
      attached_by: input.uploadedByProfileId,
    });

    if (claimDocumentError) {
      await cleanupFailedAttachment(admin, bucketId, objectPath, attachmentId, true);
      throw new Error(`Failed to link attachment to insurance claim: ${claimDocumentError.message}`);
    }
  }

  return row;
}

export async function createPrivateAttachmentSignedUrl(
  bucketId: string,
  objectPath: string,
  expiresInSeconds = 90
): Promise<string> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.storage
    .from(bucketId)
    .createSignedUrl(objectPath, expiresInSeconds, { download: false });

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate temporary signed URL');
  }
  return data.signedUrl;
}

export async function downloadPrivateAttachmentBuffer(
  bucketId: string,
  objectPath: string
): Promise<Buffer> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.storage.from(bucketId).download(objectPath);
  if (error || !data) {
    throw new Error(error?.message || 'Unable to download private attachment');
  }
  return Buffer.from(await data.arrayBuffer());
}

export async function softDeletePrivateAttachment(
  attachmentId: string,
  deletedByProfileId: string
): Promise<void> {
  const admin = getSupabaseAdminClient();
  const { error } = await admin
    .from('medical_attachments')
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: deletedByProfileId,
    })
    .eq('id', attachmentId)
    .is('deleted_at', null);

  if (error) {
    throw new Error(`Failed to soft-delete attachment: ${error.message}`);
  }
}
