import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeStoragePath,
  detectMagicMimeType,
  sanitizeFilename,
  validateAttachmentUpload,
} from '../security';
import { resolveBucketForCategory } from '../storage';
import { renderNotificationTemplate } from '../notifications';

test('validateAttachmentUpload verifies magic bytes, checksums, and blocks spoofed executables', () => {
  const validPdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
  const validated = validateAttachmentUpload({
    buffer: validPdf,
    declaredMimeType: 'application/pdf',
    originalFilename: '../../lab report (2026).pdf',
  });
  assert.equal(validated.verifiedMimeType, 'application/pdf');
  assert.equal(validated.safeFilename, 'lab_report__2026_.pdf');
  assert.equal(validated.sha256Hash.length, 64);

  // PNG magic header
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  assert.equal(detectMagicMimeType(validPng), 'image/png');

  // Spoofed script claiming to be JPEG must fail
  assert.throws(() => {
    validateAttachmentUpload({
      buffer: Buffer.from('<script>alert(1)</script>'),
      declaredMimeType: 'image/jpeg',
      originalFilename: 'xss.jpg',
    });
  }, /signature does not match/i);

  // Disallowed HTML/SVG MIME must fail
  assert.throws(() => {
    validateAttachmentUpload({
      buffer: Buffer.from('<svg></svg>'),
      declaredMimeType: 'image/svg+xml',
      originalFilename: 'bad.svg',
    });
  }, /Unsupported file type/i);
});

test('storage path and bucket routing prevent path traversal and isolate categories', () => {
  assert.equal(resolveBucketForCategory('prescription'), 'prescriptions');
  assert.equal(resolveBucketForCategory('lab_result'), 'lab-reports');
  assert.equal(resolveBucketForCategory('insurance_card'), 'insurance-docs');
  assert.equal(resolveBucketForCategory('clinical_report'), 'medical-records');
  assert.equal(resolveBucketForCategory('other'), 'clinical-attachments');

  const safePath = buildSafeStoragePath({
    patientId: '11111111-1111-4111-8111-111111111111',
    category: 'lab_result',
    attachmentId: '22222222-2222-4222-8222-222222222222',
    safeFilename: sanitizeFilename('../../../etc/passwd'),
  });
  assert.equal(
    safePath,
    '11111111-1111-4111-8111-111111111111/lab_result/22222222-2222-4222-8222-222222222222_passwd'
  );

  assert.throws(() => {
    buildSafeStoragePath({
      patientId: '../evil',
      category: 'lab_result',
      attachmentId: '22222222-2222-4222-8222-222222222222',
      safeFilename: 'ok.pdf',
    });
  }, /Invalid UUID/i);
});

test('notification templates substitute bilingual placeholders safely', () => {
  const rendered = renderNotificationTemplate('مرحباً {{patient_name}} — موعدك {{date}} الساعة {{time}}', {
    patient_name: 'أحمد',
    date: '2027-01-10',
    time: '11:00',
  });
  assert.equal(rendered, 'مرحباً أحمد — موعدك 2027-01-10 الساعة 11:00');
});
