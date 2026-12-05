import fs from 'node:fs';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db/connection';
import { authenticateRequest, canAccessPatientAttachment } from '@/lib/auth/rbac';
import { confineStoragePath } from '@/lib/uploads';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const attachmentId = Number(id);
  if (!Number.isInteger(attachmentId) || attachmentId <= 0) {
    return NextResponse.json({ error: 'Invalid attachment ID' }, { status: 400 });
  }

  const record = db.prepare('SELECT * FROM medical_attachments WHERE id = ?').get(attachmentId) as
    | {
        id: number;
        patient_id: number;
        category: string;
        original_filename: string;
        stored_filename: string;
        mime_type: string;
      }
    | undefined;

  if (!record) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  if (!canAccessPatientAttachment(db, user, record.patient_id, record.category)) {
    recordAuditLog(db, {
      user,
      action: 'ATTACHMENT_ACCESS_DENIED',
      entityType: 'medical_attachment',
      entityId: attachmentId,
      summary: `Blocked unauthorized download attempt for attachment #${attachmentId}`,
    });
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const filePath = confineStoragePath(record.stored_filename);
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: 'Attachment file missing from storage' }, { status: 404 });
    }
    const bytes = fs.readFileSync(filePath);
    recordAuditLog(db, {
      user,
      action: 'ATTACHMENT_DOWNLOADED',
      entityType: 'medical_attachment',
      entityId: attachmentId,
      summary: `Downloaded ${record.category} (${record.original_filename})`,
    });

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': record.mime_type,
        'Content-Disposition': `attachment; filename="${encodeURIComponent(record.original_filename)}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Access error' }, { status: 400 });
  }
}
