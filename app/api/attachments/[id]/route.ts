import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateRequest,
  canAccessPatientAttachment,
  hasPermission,
} from '@/lib/auth/rbac';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import {
  createPrivateAttachmentSignedUrl,
  downloadPrivateAttachmentBuffer,
  softDeletePrivateAttachment,
} from '@/lib/storage';
import { handleApiError, jsonNoStore } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });

    const { supabase, user } = auth;
    const { id: attachmentId } = await context.params;
    if (!UUID_REGEX.test(attachmentId)) {
      return jsonNoStore({ error: 'Invalid attachment ID' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    const { data: record } = await admin
      .from('medical_attachments')
      .select('id, patient_id, category, bucket_id, object_path, original_filename, mime_type, deleted_at')
      .eq('id', attachmentId)
      .maybeSingle();

    if (!record || record.deleted_at) {
      return jsonNoStore({ error: 'Not found' }, { status: 404 });
    }

    const allowed = await canAccessPatientAttachment(
      supabase,
      user,
      record.patient_id,
      record.category
    );
    if (!allowed) {
      await recordAuditLog({
        user,
        action: 'ATTACHMENT_ACCESS_DENIED',
        entityType: 'medical_attachment',
        entityId: attachmentId,
        summary: `Blocked unauthorized download attempt for attachment ${attachmentId}`,
      });
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const mode = req.nextUrl.searchParams.get('mode');
    if (mode === 'signed_url') {
      const signedUrl = await createPrivateAttachmentSignedUrl(
        record.bucket_id,
        record.object_path,
        90
      );
      await recordAuditLog({
        user,
        action: 'ATTACHMENT_SIGNED_URL_ISSUED',
        entityType: 'medical_attachment',
        entityId: attachmentId,
        summary: `Issued 90s private signed URL for ${record.category} (${record.original_filename})`,
      });
      return jsonNoStore({
        signedUrl,
        expiresInSeconds: 90,
        originalFilename: record.original_filename,
        mimeType: record.mime_type,
      });
    }

    const bytes = await downloadPrivateAttachmentBuffer(record.bucket_id, record.object_path);
    await recordAuditLog({
      user,
      action: 'ATTACHMENT_DOWNLOADED',
      entityType: 'medical_attachment',
      entityId: attachmentId,
      summary: `Downloaded ${record.category} (${record.original_filename})`,
    });

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': record.mime_type,
        'Content-Disposition': `attachment; filename="${encodeURIComponent(record.original_filename)}"`,
        'Cache-Control': 'private, no-store, max-age=0',
        Pragma: 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    return handleApiError(err, 'Access error');
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    const { user } = auth;

    if (
      !['super_admin', 'clinic_manager'].includes(user.role_code) ||
      !hasPermission(user, 'attachments:write')
    ) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const { id: attachmentId } = await context.params;
    if (!UUID_REGEX.test(attachmentId)) {
      return jsonNoStore({ error: 'Invalid attachment ID' }, { status: 400 });
    }

    await softDeletePrivateAttachment(attachmentId, user.id);
    await recordAuditLog({
      user,
      action: 'ATTACHMENT_SOFT_DELETED',
      entityType: 'medical_attachment',
      entityId: attachmentId,
      summary: `Soft-deleted medical attachment ${attachmentId}`,
    });

    return jsonNoStore({ ok: true });
  } catch (err) {
    return handleApiError(err, 'Unable to delete attachment');
  }
}
