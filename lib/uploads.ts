import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
]);

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export function resolvePrivateStorageDir(): string {
  const configured = process.env.PROMED_STORAGE_DIR?.trim();
  const base = configured
    ? path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured)
    : path.resolve(process.cwd(), 'storage', 'medical-attachments');
  fs.mkdirSync(base, { recursive: true });
  return base;
}

export function confineStoragePath(storedFilename: string): string {
  const baseDir = resolvePrivateStorageDir();
  const safeBasename = path.basename(storedFilename);
  if (!safeBasename || safeBasename !== storedFilename || safeBasename.includes('..')) {
    throw new Error('Invalid storage filename');
  }
  const resolved = path.resolve(baseDir, safeBasename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Path traversal blocked');
  }
  return resolved;
}

export function savePrivateMedicalAttachment(input: {
  originalFilename: string;
  mimeType: string;
  buffer: Buffer;
}): {
  storedFilename: string;
  checksumSha256: string;
  sizeBytes: number;
  safeOriginalName: string;
} {
  if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
    throw new Error('Unsupported file type. Allowed: PDF, JPEG, PNG, WEBP, TXT.');
  }
  if (input.buffer.length === 0 || input.buffer.length > MAX_FILE_BYTES) {
    throw new Error('File size must be between 1 byte and 10 MB.');
  }

  const ext = path.extname(input.originalFilename).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10) || '.bin';
  const storedFilename = `${Date.now()}_${crypto.randomBytes(16).toString('hex')}${ext}`;
  const targetPath = confineStoragePath(storedFilename);
  const checksumSha256 = crypto.createHash('sha256').update(input.buffer).digest('hex');

  fs.writeFileSync(targetPath, input.buffer, { mode: 0o600 });

  return {
    storedFilename,
    checksumSha256,
    sizeBytes: input.buffer.length,
    safeOriginalName: path.basename(input.originalFilename).slice(0, 180),
  };
}
