import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { dispatchNotification } from '@/lib/notifications';
import { recordAuditLog } from '@/lib/audit';
import { handleApiError, jsonNoStore } from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'notifications:send')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const admin = getSupabaseAdminClient();
    const [{ data: templates }, { data: logRows }] = await Promise.all([
      admin.from('notification_templates').select('*').order('code', { ascending: true }),
      admin
        .from('notifications')
        .select('*, patients(full_name), notification_deliveries(*)')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    const logs = (logRows ?? []).map((n) => ({
      ...n,
      patient_name: ((n.patients as unknown as { full_name?: string } | null)?.full_name) ?? null,
      deliveries: (n.notification_deliveries as unknown[]) ?? [],
    }));

    return jsonNoStore({ templates: templates ?? [], logs });
  } catch (err) {
    return handleApiError(err, 'Unable to load notifications');
  }
}

const NotificationActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('send_manual'),
    patientId: z.string().uuid().optional(),
    appointmentId: z.string().uuid().optional(),
    claimId: z.string().uuid().optional(),
    channel: z.enum(['email', 'whatsapp', 'sms']),
    recipient: z.string().min(3).max(180),
    language: z.enum(['ar', 'en']).default('ar'),
    subject: z.string().max(200).optional(),
    messageBody: z.string().min(3).max(2000),
    templateCode: z.string().max(80).optional(),
  }),
  z.object({
    action: z.literal('update_template'),
    id: z.string().uuid(),
    subjectEn: z.string().max(200).optional(),
    subjectAr: z.string().max(200).optional(),
    bodyEn: z.string().min(5).max(2000),
    bodyAr: z.string().min(5).max(2000),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'notifications:send')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const parsed = NotificationActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid notification payload', issues: parsed.error.issues }, { status: 400 });
    }

    const p = parsed.data;
    if (p.action === 'send_manual') {
      const result = await dispatchNotification({
        patientId: p.patientId,
        appointmentId: p.appointmentId,
        claimId: p.claimId,
        templateCode: p.templateCode,
        channel: p.channel,
        recipient: p.recipient.trim(),
        language: p.language,
        subject: p.subject,
        messageBody: p.messageBody,
        sentByProfileId: auth.user.id,
      });

      await recordAuditLog({
        user: auth.user,
        action: 'NOTIFICATION_DISPATCH_ATTEMPT',
        entityType: 'notification',
        entityId: result.id,
        summary: `Notification via ${p.channel} to ${p.recipient} -> ${result.deliveryStatus}`,
      });

      return jsonNoStore(
        {
          ...result,
          providerMessage: result.errorDetail || result.providerMessageId || result.deliveryStatus,
        },
        { status: 201 }
      );
    }

    const admin = getSupabaseAdminClient();
    const { error: tplErr } = await admin
      .from('notification_templates')
      .update({
        subject_en: p.subjectEn ?? null,
        subject_ar: p.subjectAr ?? null,
        body_en: p.bodyEn,
        body_ar: p.bodyAr,
      })
      .eq('id', p.id);

    if (tplErr) return jsonNoStore({ error: tplErr.message }, { status: 400 });

    await recordAuditLog({
      user: auth.user,
      action: 'NOTIFICATION_TEMPLATE_UPDATED',
      entityType: 'notification_template',
      entityId: p.id,
      summary: `Updated bilingual notification template ${p.id}`,
    });

    return jsonNoStore({ ok: true });
  } catch (err) {
    return handleApiError(err, 'Unable to process notification request');
  }
}
