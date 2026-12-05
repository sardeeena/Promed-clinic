import { createHmac } from 'node:crypto';

const PUBLIC_APPOINTMENT_REFERENCE = /^PRM-\d{4}-\d{4,6}$/i;

export function normalizePublicAppointmentReference(value: string): string | null {
  const normalized = value.trim().toUpperCase();
  return PUBLIC_APPOINTMENT_REFERENCE.test(normalized) ? normalized : null;
}

export function hashLookupPhone(normalizedPhone: string, secret = process.env.SUPABASE_SECRET_KEY): string {
  if (!secret) throw new Error('Server-only Supabase secret is required for lookup rate limiting');
  return createHmac('sha256', secret).update(normalizedPhone).digest('hex');
}
