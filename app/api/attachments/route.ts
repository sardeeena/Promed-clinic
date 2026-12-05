import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db/connection';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { savePrivateMedicalAttachment } from '@/lib/uploads';
import { recordAuditLog } from '@/lib/audit';

const ALLOWED_CATEGORIES = new Set([
  'clinical_report',
  'lab_result',
  'imaging',
  'insurance_card',
  'passport_id',
  'gop_document',
  'other',
]);

export async function POST(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'attachments:write')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const formData = await req.formData().catch(() => null);
  if (!formData) return NextResponse.json({ error: 'Multipart form data required' }, { status: 400 });

  const file = formData.get('file');
  const patientId = Number(formData.get('patientId'));
  const category = String(formData.get('category') || 'other');
  const encounterId = formData.get('encounterId') ? Number(formData.get('encounterId')) : null;
  const labOrderId = formData.get('labOrderId') ? Number(formData.get('labOrderId')) : null;

  if (!(file instanceof File) || !Number.isInteger(patientId) || patientId <= 0 || !ALLOWED_CATEGORIES.has(category)) {
    return NextResponse.json({ error: 'Invalid upload parameters' }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    const saved = savePrivateMedicalAttachment({
      originalFilename: file.name,
      mimeType: file.type,
      buffer,
    });

    const res = db
      .prepare(
        `INSERT INTO medical_attachments (patient_id, encounter_id, lab_order_id, category, original_filename, stored_filename, mime_type, size_bytes, checksum_sha256, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        patientId,
        encounterId,
        labOrderId,
        category,
        saved.safeOriginalName,
        saved.storedFilename,
        file.type,
        saved.sizeBytes,
        saved.checksumSha256,
        user!.id
      );

    const attachmentId = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      user,
      action: 'MEDICAL_ATTACHMENT_UPLOADED',
      entityType: 'medical_attachment',
      entityId: attachmentId,
      summary: `Uploaded ${category} (${saved.safeOriginalName}) for patient #${patientId}`,
    });

    return NextResponse.json(
      {
        attachmentId,
        originalFilename: saved.safeOriginalName,
        category,
        sizeBytes: saved.sizeBytes,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'File upload failed' },
      { status: 400 }
    );
  }
}
