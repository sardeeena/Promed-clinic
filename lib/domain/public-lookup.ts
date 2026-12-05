import { createHash } from 'node:crypto';

const PUBLIC_APPOINTMENT_REFERENCE = /^PRM-\d{4}-\d{4,6}$/i;

export function normalizePublicAppointmentReference(value: string): string | null {
  const normalized = value.trim().toUpperCase();
  return PUBLIC_APPOINTMENT_REFERENCE.test(normalized) ? normalized : null;
}

export function hashLookupPhone(normalizedPhone: string): string {
  return createHash('sha256').update(normalizedPhone).digest('hex');
}
