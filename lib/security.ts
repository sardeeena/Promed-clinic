import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdminClient } from './supabase/admin';
import { isSupabaseConfigError } from './supabase/config';

export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MiB

export function getClientIp(req: NextRequest | Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  return realIp || 'unknown';
}

export async function consumeRateLimit(params: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.rpc('consume_rate_limit', {
    p_key: params.key,
    p_limit: params.limit,
    p_window_seconds: params.windowSeconds,
  });
  if (error) {
    throw error;
  }
  return data === true;
}

export function detectMagicMimeType(buffer: Buffer): string | null {
  if (buffer.length >= 4 && buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) {
    return 'application/pdf'; // %PDF
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function validateAttachmentUpload(input: {
  buffer: Buffer;
  declaredMimeType: string;
  originalFilename: string;
}): { verifiedMimeType: string; safeFilename: string; sha256Hash: string } {
  if (input.buffer.length === 0 || input.buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new Error('File size must be between 1 byte and 10 MB.');
  }

  const normalizedDeclared = input.declaredMimeType.trim().toLowerCase();
  if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(normalizedDeclared)) {
    throw new Error('Unsupported file type. Allowed formats: PDF, JPEG, PNG, WEBP.');
  }

  const detectedMime = detectMagicMimeType(input.buffer);
  if (!detectedMime || detectedMime !== normalizedDeclared) {
    throw new Error('File signature does not match declared file format.');
  }

  const safeFilename = sanitizeFilename(input.originalFilename);
  const sha256Hash = crypto.createHash('sha256').update(input.buffer).digest('hex');

  return {
    verifiedMimeType: detectedMime,
    safeFilename,
    sha256Hash,
  };
}

export function sanitizeFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() || 'document';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.');
  return cleaned.slice(0, 120) || 'document';
}

export function buildSafeStoragePath(params: {
  patientId: string;
  category: string;
  attachmentId: string;
  safeFilename: string;
}): string {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(params.patientId) || !uuidRegex.test(params.attachmentId)) {
    throw new Error('Invalid UUID for storage path');
  }
  const safeCat = params.category.replace(/[^a-z_]/g, '');
  if (!safeCat) {
    throw new Error('Invalid attachment category');
  }
  return `${params.patientId}/${safeCat}/${params.attachmentId}_${sanitizeFilename(params.safeFilename)}`;
}

export function jsonNoStore(data: unknown, init?: ResponseInit): NextResponse {
  const res = NextResponse.json(data, init);
  res.headers.set('Cache-Control', 'private, no-store, max-age=0');
  res.headers.set('Pragma', 'no-cache');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  return res;
}

export function handleApiError(err: unknown, fallbackMessage: string, status = 500): NextResponse {
  if (isSupabaseConfigError(err)) {
    return jsonNoStore({ error: err.message, code: err.code }, { status: 503 });
  }
  const msg = err instanceof Error ? err.message : fallbackMessage;
  return jsonNoStore({ error: msg || fallbackMessage }, { status });
}
