import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      files.push(...walkFiles(full));
    } else if (e.isFile() && /\.(ts|tsx|js|jsx|mjs)$/.test(e.name)) {
      files.push(full);
    }
  }
  return files;
}

test('public appointment lookup rejects wildcard references and hashes phone-based rate-limit keys', async () => {
  const { normalizePublicAppointmentReference, hashLookupPhone } = await import('./public-lookup');
  assert.equal(normalizePublicAppointmentReference('PRM-2027-00001'), 'PRM-2027-00001');
  assert.equal(normalizePublicAppointmentReference('prm-2027-00001'), 'PRM-2027-00001');
  assert.equal(normalizePublicAppointmentReference('PRM-2027-%'), null);
  assert.equal(normalizePublicAppointmentReference('PRM-2027-_0001'), null);
  assert.equal(normalizePublicAppointmentReference('anything'), null);

  const hash = hashLookupPhone('201001234567', 'test-server-secret');
  assert.equal(hash.length, 64);
  assert.ok(!hash.includes('201001234567'));
  assert.equal(hashLookupPhone('201001234567', 'test-server-secret'), hash);
  assert.notEqual(hashLookupPhone('201001234567', 'different-secret'), hash);
});

test('runtime codebase contains zero legacy SQLite or browser secret leakage', () => {
  const root = process.cwd();
  const runtimeFiles = [
    ...walkFiles(path.join(root, 'app')),
    ...walkFiles(path.join(root, 'components')),
    ...walkFiles(path.join(root, 'lib')),
  ].filter((f) => !f.endsWith('.test.ts'));

  for (const file of runtimeFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!content.includes('node:sqlite'), `Forbidden node:sqlite import in ${file}`);
    assert.ok(!content.includes('promed_token'), `Forbidden legacy promed_token in ${file}`);
    assert.ok(!content.includes('PROMED_ADMIN_PASSCODE'), `Forbidden PROMED_ADMIN_PASSCODE in ${file}`);
    assert.ok(!content.includes('NEXT_PUBLIC_SUPABASE_SECRET'), `Forbidden public secret env in ${file}`);

    if (file.includes(`${path.sep}components${path.sep}`)) {
      assert.ok(!content.includes('SUPABASE_SECRET_KEY'), `Server secret referenced in client component ${file}`);
    }
  }
});

test('all 9 ordered Supabase migrations and 25 Next.js API routes exist', () => {
  const root = process.cwd();
  const migrations = fs
    .readdirSync(path.join(root, 'supabase/migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  assert.equal(migrations.length, 9);
  assert.ok(migrations.some((name) => name === '202612050009_public_booking_patient_isolation.sql'));
  assert.ok(migrations.some((name) => name === '202612050008_atomic_patient_portal_registration.sql'));

  const expectedRoutes = [
    'app/api/attachments/route.ts',
    'app/api/attachments/[id]/route.ts',
    'app/api/auth/bootstrap/route.ts',
    'app/api/auth/callback/route.ts',
    'app/api/auth/login/route.ts',
    'app/api/auth/logout/route.ts',
    'app/api/auth/mfa/route.ts',
    'app/api/auth/register-patient/route.ts',
    'app/api/auth/status/route.ts',
    'app/api/patient-portal/route.ts',
    'app/api/portal/admin/route.ts',
    'app/api/portal/appointments/route.ts',
    'app/api/portal/dashboard/route.ts',
    'app/api/portal/doctors/route.ts',
    'app/api/portal/emr/route.ts',
    'app/api/portal/finance/route.ts',
    'app/api/portal/insurance/route.ts',
    'app/api/portal/notifications/route.ts',
    'app/api/portal/patients/route.ts',
    'app/api/portal/patients/[id]/route.ts',
    'app/api/public/appointments/route.ts',
    'app/api/public/appointments/lookup/route.ts',
    'app/api/public/availability/route.ts',
    'app/api/public/clinic/route.ts',
    'app/api/public/international-enquiry/route.ts',
  ];

  for (const rel of expectedRoutes) {
    assert.ok(fs.existsSync(path.join(root, rel)), `Missing expected API route ${rel}`);
  }
});
