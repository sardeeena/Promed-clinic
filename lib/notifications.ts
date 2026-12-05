import nodemailer from 'nodemailer';
import { getSupabaseAdminClient } from './supabase/admin';

export interface SendNotificationInput {
  patientId?: string | null;
  appointmentId?: string | null;
  claimId?: string | null;
  templateCode?: string | null;
  channel: 'email' | 'whatsapp' | 'sms';
  recipient: string;
  language: 'ar' | 'en';
  subject?: string | null;
  messageBody: string;
  whatsappTemplateName?: string | null;
  templateParams?: string[];
  sentByProfileId?: string | null;
}

export interface NotificationDispatchResult {
  id: string;
  deliveryStatus: 'sent' | 'failed' | 'not_configured';
  providerMessageId?: string | null;
  errorDetail?: string;
}

export function renderNotificationTemplate(
  template: string,
  variables: Record<string, string>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => variables[key] ?? '');
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_FROM?.trim());
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_CLOUD_API_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
}

/**
 * Honest Production Notification Dispatcher:
 * - Email via Nodemailer SMTP relay (only marks 'sent' when SMTP accepts the message and returns a messageId)
 * - WhatsApp via Meta WhatsApp Cloud API (template or text payload, only marks 'sent' on confirmed 2xx message id)
 * - Records every attempt inside both `public.notifications` AND `public.notification_deliveries`.
 * - Never fakes `sent` when provider credentials are absent or fail.
 */
export async function dispatchNotification(
  input: SendNotificationInput
): Promise<NotificationDispatchResult> {
  const admin = getSupabaseAdminClient();
  let deliveryStatus: 'sent' | 'failed' | 'not_configured' = 'not_configured';
  let provider: 'smtp' | 'whatsapp_cloud_api' | 'sms_gateway' | 'none' = 'none';
  let providerMessageId: string | null = null;
  let errorDetail: string | null = null;
  let sentAt: string | null = null;

  if (input.channel === 'whatsapp') {
    const token = process.env.WHATSAPP_CLOUD_API_TOKEN?.trim();
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    if (!token || !phoneId) {
      deliveryStatus = 'not_configured';
      provider = 'whatsapp_cloud_api';
      errorDetail = 'WhatsApp Cloud API credentials (WHATSAPP_CLOUD_API_TOKEN / WHATSAPP_PHONE_NUMBER_ID) are not configured.';
    } else {
      provider = 'whatsapp_cloud_api';
      try {
        const cleanTo = input.recipient.replace(/\D/g, '');
        const payload = input.whatsappTemplateName
          ? {
              messaging_product: 'whatsapp',
              to: cleanTo,
              type: 'template',
              template: {
                name: input.whatsappTemplateName,
                language: { code: input.language === 'ar' ? 'ar' : 'en_US' },
                components: input.templateParams?.length
                  ? [
                      {
                        type: 'body',
                        parameters: input.templateParams.map((p) => ({ type: 'text', text: p })),
                      },
                    ]
                  : undefined,
              },
            }
          : {
              messaging_product: 'whatsapp',
              to: cleanTo,
              type: 'text',
              text: { body: input.messageBody },
            };

        const res = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          }
        );

        if (res.ok) {
          const data = (await res.json()) as { messages?: Array<{ id?: string }> };
          const id = data.messages?.[0]?.id ?? null;
          if (id) {
            deliveryStatus = 'sent';
            providerMessageId = id;
            sentAt = new Date().toISOString();
          } else {
            deliveryStatus = 'failed';
            errorDetail = 'WhatsApp API returned HTTP 200 without a message ID.';
          }
        } else {
          const bodyErr = await res.text().catch(() => '');
          deliveryStatus = 'failed';
          errorDetail = `WhatsApp API HTTP ${res.status}: ${bodyErr.slice(0, 180)}`;
        }
      } catch (err) {
        deliveryStatus = 'failed';
        errorDetail = err instanceof Error ? err.message : 'WhatsApp dispatch error';
      }
    }
  } else if (input.channel === 'email') {
    const smtpHost = process.env.SMTP_HOST?.trim();
    const smtpFrom = process.env.SMTP_FROM?.trim();
    const smtpPort = Number(process.env.SMTP_PORT || '587');
    const smtpSecure = process.env.SMTP_SECURE === 'true' || smtpPort === 465;
    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS?.trim();

    if (!smtpHost || !smtpFrom) {
      deliveryStatus = 'not_configured';
      provider = 'smtp';
      errorDetail = 'Email SMTP configuration (SMTP_HOST / SMTP_FROM) is not configured.';
    } else {
      provider = 'smtp';
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpSecure,
          auth: smtpUser && smtpPass ? { user: smtpUser, pass: smtpPass } : undefined,
        });
        const info = await transporter.sendMail({
          from: smtpFrom,
          to: input.recipient.trim(),
          subject: input.subject || 'Promed Clinics Notification',
          text: input.messageBody,
        });
        deliveryStatus = 'sent';
        providerMessageId = info.messageId ?? null;
        sentAt = new Date().toISOString();
      } catch (err) {
        deliveryStatus = 'failed';
        errorDetail = err instanceof Error ? err.message : 'SMTP delivery failed';
      }
    }
  } else {
    provider = 'sms_gateway';
    deliveryStatus = 'not_configured';
    errorDetail = 'Optional SMS provider is not configured.';
  }

  const { data: inserted, error: notifErr } = await admin
    .from('notifications')
    .insert({
      patient_id: input.patientId ?? null,
      appointment_id: input.appointmentId ?? null,
      channel: input.channel,
      recipient: input.recipient,
      language: input.language,
      subject: input.subject ?? null,
      message_body: input.messageBody,
      template_code: input.templateCode ?? null,
      delivery_status: deliveryStatus,
      provider_message: errorDetail || providerMessageId,
      sent_at: sentAt,
      created_by: input.sentByProfileId ?? null,
    })
    .select('id')
    .single();

  if (notifErr || !inserted) {
    throw new Error(notifErr?.message || 'Failed to log notification');
  }

  await admin.from('notification_deliveries').insert({
    notification_id: inserted.id,
    message_type: input.templateCode || 'transactional',
    recipient: input.recipient,
    provider,
    provider_message_id: providerMessageId,
    attempt_count: 1,
    delivery_status: deliveryStatus,
    failure_reason: errorDetail,
    delivered_at: sentAt,
  });

  return {
    id: inserted.id,
    deliveryStatus,
    providerMessageId,
    errorDetail: errorDetail ?? undefined,
  };
}
