import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/connection';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { dispatchNotification } from '@/lib/notifications';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'notifications:send')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const templates = db.prepare('SELECT * FROM notification_templates ORDER BY code ASC').all();
  const logs = db
    .prepare(
      `SELECT n.*, p.full_name as patient_name
       FROM notifications n
       LEFT JOIN patients p ON p.id = n.patient_id
       ORDER BY n.created_at DESC LIMIT 100`
    )
    .all();

  return NextResponse.json({ templates, logs });
}

const NotificationActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('send_manual'),
    patientId: z.number().int().positive().optional(),
    appointmentId: z.number().int().positive().optional(),
    claimId: z.number().int().positive().optional(),
    channel: z.enum(['email', 'whatsapp', 'sms']),
    recipient: z.string().min(3).max(180),
    language: z.enum(['ar', 'en']).default('ar'),
    subject: z.string().max(200).optional(),
    messageBody: z.string().min(3).max(2000),
    templateCode: z.string().max(80).optional(),
  }),
  z.object({
    action: z.literal('update_template'),
    id: z.number().int().positive(),
    subjectEn: z.string().max(200).optional(),
    subjectAr: z.string().max(200).optional(),
    bodyEn: z.string().min(5).max(2000),
    bodyAr: z.string().min(5).max(2000),
  }),
]);

export async function POST(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasPermission(user, 'notifications:send')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const parsed = NotificationActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid notification payload' }, { status: 400 });
  }

  const p = parsed.data;
  if (p.action === 'send_manual') {
    const result = await dispatchNotification(db, {
      patientId: p.patientId,
      appointmentId: p.appointmentId,
      claimId: p.claimId,
      templateCode: p.templateCode,
      channel: p.channel,
      recipient: p.recipient.trim(),
      language: p.language,
      subject: p.subject,
      messageBody: p.messageBody,
      sentByUserId: user!.id,
    });
    recordAuditLog(db, {
      user,
      action: 'NOTIFICATION_DISPATCH_ATTEMPT',
      entityType: 'notification',
      entityId: result.id,
      summary: `Notification via ${p.channel} to ${p.recipient} -> ${result.deliveryStatus}`,
    });
    return NextResponse.json(result, { status: 201 });
  }

  db.prepare(
    `UPDATE notification_templates
     SET subject_en = ?, subject_ar = ?, body_en = ?, body_ar = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(p.subjectEn ?? null, p.subjectAr ?? null, p.bodyEn, p.bodyAr, p.id);

  recordAuditLog(db, {
    user,
    action: 'NOTIFICATION_TEMPLATE_UPDATED',
    entityType: 'notification_template',
    entityId: p.id,
    summary: `Updated bilingual notification template #${p.id}`,
  });

  return NextResponse.json({ ok: true });
}
