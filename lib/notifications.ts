import type { DatabaseSync } from 'node:sqlite';

export interface SendNotificationInput {
  patientId?: number | null;
  appointmentId?: number | null;
  claimId?: number | null;
  templateCode?: string | null;
  channel: 'email' | 'whatsapp' | 'sms';
  recipient: string;
  language: 'ar' | 'en';
  subject?: string | null;
  messageBody: string;
  sentByUserId?: number | null;
}

export interface NotificationDispatchResult {
  id: number;
  deliveryStatus: 'sent' | 'failed' | 'not_configured';
  errorDetail?: string;
}

export function renderNotificationTemplate(
  template: string,
  variables: Record<string, string>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => variables[key] ?? '');
}

/**
 * Honest Notification Dispatcher:
 * Never marks a message 'sent' unless a real configured provider confirms delivery.
 * When SMTP or WhatsApp Cloud API credentials are absent, stores status 'not_configured'.
 */
export async function dispatchNotification(
  db: DatabaseSync,
  input: SendNotificationInput
): Promise<NotificationDispatchResult> {
  let deliveryStatus: 'sent' | 'failed' | 'not_configured' = 'not_configured';
  let providerMessageId: string | null = null;
  let errorDetail: string | null = null;
  let sentAt: string | null = null;

  if (input.channel === 'whatsapp') {
    const token = process.env.WHATSAPP_CLOUD_API_TOKEN?.trim();
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    if (!token || !phoneId) {
      deliveryStatus = 'not_configured';
      errorDetail = 'WhatsApp Cloud API credentials (WHATSAPP_CLOUD_API_TOKEN / WHATSAPP_PHONE_NUMBER_ID) are not configured.';
    } else {
      try {
        const cleanTo = input.recipient.replace(/\D/g, '');
        const res = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: cleanTo,
            type: 'text',
            text: { body: input.messageBody },
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { messages?: Array<{ id?: string }> };
          deliveryStatus = 'sent';
          providerMessageId = data.messages?.[0]?.id ?? null;
          sentAt = new Date().toISOString();
        } else {
          deliveryStatus = 'failed';
          errorDetail = `WhatsApp API responded with HTTP ${res.status}`;
        }
      } catch (err) {
        deliveryStatus = 'failed';
        errorDetail = err instanceof Error ? err.message : 'WhatsApp dispatch error';
      }
    }
  } else if (input.channel === 'email') {
    const smtpHost = process.env.SMTP_HOST?.trim();
    const smtpFrom = process.env.SMTP_FROM?.trim();
    if (!smtpHost || !smtpFrom) {
      deliveryStatus = 'not_configured';
      errorDetail = 'Email SMTP configuration (SMTP_HOST / SMTP_FROM) is not configured.';
    } else {
      // Ready for SMTP relay integration; never fake confirmation if no SMTP transport confirmed
      deliveryStatus = 'not_configured';
      errorDetail = 'SMTP relay transport not active in container environment; message logged in queue.';
    }
  } else {
    deliveryStatus = 'not_configured';
    errorDetail = 'Optional SMS provider is not configured.';
  }

  const res = db
    .prepare(
      `INSERT INTO notifications (patient_id, appointment_id, claim_id, template_code, channel, recipient, language, subject, message_body, delivery_status, provider_message_id, error_detail, sent_by, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.patientId ?? null,
      input.appointmentId ?? null,
      input.claimId ?? null,
      input.templateCode ?? null,
      input.channel,
      input.recipient,
      input.language,
      input.subject ?? null,
      input.messageBody,
      deliveryStatus,
      providerMessageId,
      errorDetail,
      input.sentByUserId ?? null,
      sentAt
    );

  return {
    id: Number(res.lastInsertRowid),
    deliveryStatus,
    errorDetail: errorDetail ?? undefined,
  };
}
