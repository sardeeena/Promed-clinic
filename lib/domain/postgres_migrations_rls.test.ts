import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

async function createMigratedPostgres(): Promise<PGlite> {
  const pg = new PGlite();
  const root = process.cwd();
  const bootstrapSql = fs.readFileSync(path.join(root, 'supabase/tests/pglite_bootstrap.sql'), 'utf8');
  await pg.exec(bootstrapSql);

  const migrationsDir = path.join(root, 'supabase/migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await pg.exec(sql);
  }

  const seedSql = fs.readFileSync(path.join(root, 'supabase/seed.sql'), 'utf8');
  await pg.exec(seedSql);
  return pg;
}

async function createTestUser(
  pg: PGlite,
  opts: { id: string; email: string; nameEn: string; nameAr: string; roleCode: string; branchId: string }
) {
  await pg.query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [opts.id, opts.email]);
  await pg.query(
    `INSERT INTO public.profiles (id, branch_id, email, full_name_en, full_name_ar, is_active)
     VALUES ($1, $2, $3, $4, $5, TRUE)`,
    [opts.id, opts.branchId, opts.email, opts.nameEn, opts.nameAr]
  );
  const roleRes = await pg.query<{ id: string }>('SELECT id FROM public.roles WHERE code = $1', [opts.roleCode]);
  await pg.query(
    `INSERT INTO public.user_roles (profile_id, role_id, branch_id, is_primary)
     VALUES ($1, $2, $3, TRUE)`,
    [opts.id, roleRes.rows[0].id, opts.branchId]
  );
}

test('Supabase PostgreSQL migrations 0001-0009 and seed install cleanly from scratch', async () => {
  const pg = await createMigratedPostgres();

  const tables = await pg.query<{ tablename: string; rowsecurity: boolean }>(
    `SELECT tablename, rowsecurity
     FROM pg_tables
     WHERE schemaname = 'public'
     ORDER BY tablename`
  );
  assert.equal(tables.rows.length, 76, `The authoritative migrations must create exactly 76 public tables; got ${tables.rows.length}`);
  const withoutRls = tables.rows.filter((t) => !t.rowsecurity).map((t) => t.tablename);
  assert.deepEqual(withoutRls, [], `All public tables must enable RLS; missing on: ${withoutRls.join(', ')}`);

  const buckets = await pg.query<{ id: string; public: boolean }>(
    'SELECT id, public FROM storage.buckets ORDER BY id'
  );
  assert.equal(buckets.rows.length, 5);
  assert.ok(buckets.rows.every((b) => b.public === false), 'Every storage bucket must be private');

  const storagePolicies = await pg.query<{ policyname: string }>(
    `SELECT policyname FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects'
     ORDER BY policyname`
  );
  assert.deepEqual(
    storagePolicies.rows.map((p) => p.policyname),
    [
      'promed_storage_objects_delete',
      'promed_storage_objects_insert',
      'promed_storage_objects_select',
      'promed_storage_objects_update',
    ],
    'Storage object policies must be installed without modifying managed storage.buckets'
  );

  const seedCounts = await pg.query<{ roles: string; perms: string; specs: string; docs: string }>(
    `SELECT
       (SELECT COUNT(*) FROM public.roles)::text AS roles,
       (SELECT COUNT(*) FROM public.permissions)::text AS perms,
       (SELECT COUNT(*) FROM public.specialties)::text AS specs,
       (SELECT COUNT(*) FROM public.doctors)::text AS docs`
  );
  assert.equal(seedCounts.rows[0].roles, '7');
  assert.equal(seedCounts.rows[0].perms, '28');
  assert.equal(seedCounts.rows[0].specs, '6');
  assert.equal(seedCounts.rows[0].docs, '6');

  await pg.close();
});

test('patient registration and public booking RPCs are executable only by service_role', async () => {
  const pg = await createMigratedPostgres();
  const grants = await pg.query<{
    register_anon: boolean;
    register_authenticated: boolean;
    register_service: boolean;
    booking_anon: boolean;
    booking_authenticated: boolean;
    booking_service: boolean;
  }>(
    `SELECT
      has_function_privilege('anon', 'public.register_patient_portal_account(uuid,uuid,text,text,text,text,text,inet)', 'EXECUTE') AS register_anon,
      has_function_privilege('authenticated', 'public.register_patient_portal_account(uuid,uuid,text,text,text,text,text,inet)', 'EXECUTE') AS register_authenticated,
      has_function_privilege('service_role', 'public.register_patient_portal_account(uuid,uuid,text,text,text,text,text,inet)', 'EXECUTE') AS register_service,
      has_function_privilege('anon', 'public.book_public_appointment_atomic(uuid,uuid,uuid,date,time,time,text,text,text,text,text,text,boolean)', 'EXECUTE') AS booking_anon,
      has_function_privilege('authenticated', 'public.book_public_appointment_atomic(uuid,uuid,uuid,date,time,time,text,text,text,text,text,text,boolean)', 'EXECUTE') AS booking_authenticated,
      has_function_privilege('service_role', 'public.book_public_appointment_atomic(uuid,uuid,uuid,date,time,time,text,text,text,text,text,text,boolean)', 'EXECUTE') AS booking_service`
  );
  assert.deepEqual(grants.rows[0], {
    register_anon: false,
    register_authenticated: false,
    register_service: true,
    booking_anon: false,
    booking_authenticated: false,
    booking_service: true,
  });
  await pg.close();
});

test('public bookings never attach an unverified phone number to an existing patient chart', async () => {
  const pg = await createMigratedPostgres();
  const branchId = (await pg.query<{ id: string }>('SELECT id FROM public.branches LIMIT 1')).rows[0].id;
  const doc = (await pg.query<{ id: string; specialty_id: string }>(
    'SELECT id, specialty_id FROM public.doctors LIMIT 1'
  )).rows[0];
  const phone = '+201009998877';
  const normalizedPhone = '201009998877';

  // Existing chart with this number must not be reused by anonymous public booking.
  const legacyPatientId = (await pg.query<{ id: string }>(
    `INSERT INTO public.patients (patient_number, branch_id, full_name, phone, phone_normalized)
     VALUES ('PRM-P-LEGACY-BOOK', $1, 'Existing Chart', $2, $3) RETURNING id`,
    [branchId, phone, normalizedPhone]
  )).rows[0].id;

  const first = (await pg.query<{ book_public_appointment_atomic: { patientId: string } }>(
    `SELECT public.book_public_appointment_atomic(
      $1::uuid, $2::uuid, $3::uuid, '2027-01-02'::date, '11:00'::time, '11:30'::time,
      'Visitor One', $4, $5, 'one@example.test', 'en', 'Consultation', FALSE
    )`,
    [branchId, doc.id, doc.specialty_id, phone, normalizedPhone]
  )).rows[0].book_public_appointment_atomic;

  const second = (await pg.query<{ book_public_appointment_atomic: { patientId: string } }>(
    `SELECT public.book_public_appointment_atomic(
      $1::uuid, $2::uuid, $3::uuid, '2027-01-02'::date, '11:30'::time, '12:00'::time,
      'Visitor Two', $4, $5, 'two@example.test', 'en', 'Consultation', FALSE
    )`,
    [branchId, doc.id, doc.specialty_id, phone, normalizedPhone]
  )).rows[0].book_public_appointment_atomic;

  assert.notEqual(first.patientId, legacyPatientId);
  assert.notEqual(second.patientId, legacyPatientId);
  assert.notEqual(first.patientId, second.patientId);

  const legacy = await pg.query<{ id: string; full_name: string }>(
    'SELECT id, full_name FROM public.patients WHERE id = $1',
    [legacyPatientId]
  );
  assert.equal(legacy.rows[0].full_name, 'Existing Chart');

  const beforeFailedBooking = await pg.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM public.patients WHERE phone_normalized = $1',
    [normalizedPhone]
  );
  await assert.rejects(
    pg.query(
      `SELECT public.book_public_appointment_atomic(
        $1::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, $2::uuid,
        '2027-01-02'::date, '13:00'::time, '13:30'::time,
        'Failed Visitor', $3, $4, NULL, 'en', 'Invalid doctor test', FALSE
      )`,
      [branchId, doc.specialty_id, phone, normalizedPhone]
    )
  );
  const afterFailedBooking = await pg.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM public.patients WHERE phone_normalized = $1',
    [normalizedPhone]
  );
  assert.equal(afterFailedBooking.rows[0].count, beforeFailedBooking.rows[0].count);

  const appointments = await pg.query<{ patient_id: string }>(
    `SELECT patient_id FROM public.appointments
     WHERE patient_id IN ($1, $2) ORDER BY created_at`,
    [first.patientId, second.patientId]
  );
  assert.deepEqual(appointments.rows.map((r) => r.patient_id), [first.patientId, second.patientId]);

  await pg.close();
});

test('patient portal registration RPC is atomic, creates the required patient link, and never claims an unverified legacy record', async () => {
  const pg = await createMigratedPostgres();
  const branchId = (await pg.query<{ id: string }>('SELECT id FROM public.branches LIMIT 1')).rows[0].id;
  const profileId = '99999999-9999-4999-8999-999999999999';
  const email = 'new.patient@example.test';
  const phone = '+201001234567';
  const normalizedPhone = '201001234567';

  await pg.query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [profileId, email]);

  // A matching phone on an unlinked legacy record is not proof of identity.
  const legacyPatientId = (
    await pg.query<{ id: string }>(
      `INSERT INTO public.patients (patient_number, branch_id, full_name, phone, phone_normalized)
       VALUES ('PRM-P-LEGACY', $1, 'Legacy Patient', $2, $3) RETURNING id`,
      [branchId, phone, normalizedPhone]
    )
  ).rows[0].id;

  const registeredPatientId = (
    await pg.query<{ register_patient_portal_account: string }>(
      `SELECT public.register_patient_portal_account(
        $1::uuid, $2::uuid, $3, $4, $5, $6, 'en', '203.0.113.10'::inet
      )`,
      [profileId, branchId, email, 'New Patient', phone, normalizedPhone]
    )
  ).rows[0].register_patient_portal_account;

  assert.notEqual(registeredPatientId, legacyPatientId);
  const patientLink = await pg.query<{ patient_id: string }>(
    'SELECT patient_id FROM public.patient_profiles WHERE profile_id = $1',
    [profileId]
  );
  assert.equal(patientLink.rows[0].patient_id, registeredPatientId);

  const role = await pg.query<{ code: string }>(
    `SELECT r.code FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.profile_id = $1`,
    [profileId]
  );
  assert.equal(role.rows[0].code, 'patient');

  const consent = await pg.query<{ granted: boolean; consent_type: string }>(
    'SELECT granted, consent_type FROM public.patient_consents WHERE patient_id = $1',
    [registeredPatientId]
  );
  assert.equal(consent.rows.length, 1);
  assert.equal(consent.rows[0].granted, true);
  assert.equal(consent.rows[0].consent_type, 'portal_access');

  const history = await pg.query<{ patient_id: string }>(
    'SELECT patient_id FROM public.patient_medical_histories WHERE patient_id = $1',
    [registeredPatientId]
  );
  assert.equal(history.rows.length, 1);

  const unchangedLegacy = await pg.query<{ profile_id: string | null }>(
    'SELECT profile_id FROM public.patients WHERE id = $1',
    [legacyPatientId]
  );
  assert.equal(unchangedLegacy.rows[0].profile_id, null);

  await assert.rejects(
    pg.query(
      `SELECT public.register_patient_portal_account(
        $1::uuid, $2::uuid, $3, $4, $5, $6, 'en', '203.0.113.10'::inet
      )`,
      [profileId, branchId, email, 'New Patient', phone, normalizedPhone]
    )
  );

  await pg.close();
});

test('Atomic RPCs enforce double-booking block, bootstrap lock, signed EMR immutability, and financial guards', async () => {
  const pg = await createMigratedPostgres();
  const branchId = (await pg.query<{ id: string }>('SELECT id FROM public.branches LIMIT 1')).rows[0].id;
  const docRow = (await pg.query<{ id: string; specialty_id: string }>('SELECT id, specialty_id FROM public.doctors LIMIT 1')).rows[0];

  // 1. One-time Super Admin bootstrap claim & permanent lock
  const adminUuid = '11111111-1111-4111-8111-111111111111';
  const secondUuid = '22222222-2222-4222-8222-222222222222';
  await pg.query('INSERT INTO auth.users (id, email) VALUES ($1, $2), ($3, $4)', [
    adminUuid,
    'director@promedclinics.com',
    secondUuid,
    'attacker@promedclinics.com',
  ]);

  await pg.query(
    'SELECT public.claim_first_super_admin($1, $2, $3, $4, $5)',
    [adminUuid, branchId, 'director@promedclinics.com', 'Clinic Director', 'مدير العيادة']
  );

  // Verify custom_access_token_hook injects DB-backed app_metadata.role_code & is_active
  const hookRes = await pg.query<{ custom_access_token_hook: { claims: { app_metadata: { role_code: string; is_active: boolean } } } }>(
    `SELECT internal.custom_access_token_hook(jsonb_build_object('user_id', $1::text, 'claims', '{}'::jsonb))`,
    [adminUuid]
  );
  assert.equal(hookRes.rows[0].custom_access_token_hook.claims.app_metadata.role_code, 'super_admin');
  assert.equal(hookRes.rows[0].custom_access_token_hook.claims.app_metadata.is_active, true);

  await assert.rejects(
    pg.query('SELECT public.claim_first_super_admin($1, $2, $3, $4, $5)', [
      secondUuid,
      branchId,
      'attacker@promedclinics.com',
      'Fake Admin',
      'وهمي',
    ]),
    /permanently locked/i
  );

  // 2. Concurrent / duplicate slot booking prevention (Saturday 2027-01-02 11:00)
  const booked = await pg.query<{ book_appointment_atomic: { appointmentId: string; patientId: string; referenceCode: string } }>(
    `SELECT public.book_appointment_atomic(
       $1::uuid, $2::uuid, $3::uuid, '2027-01-02'::date, '11:00'::time, '11:30'::time,
       'online', 'confirmed', NULL, 'Salma Tarek', '01012345678', '201012345678', 'salma@example.com', 'ar', 'ENT consult'
     )`,
    [branchId, docRow.id, docRow.specialty_id]
  );
  const patId = booked.rows[0].book_appointment_atomic.patientId;
  const apptId = booked.rows[0].book_appointment_atomic.appointmentId;

  await assert.rejects(
    pg.query(
      `SELECT public.book_appointment_atomic(
         $1::uuid, $2::uuid, $3::uuid, '2027-01-02'::date, '11:00'::time, '11:30'::time,
         'reception', 'confirmed', NULL, 'Another Patient', '01099998888', '201099998888', NULL, 'en', 'Duplicate slot'
       )`,
      [branchId, docRow.id, docRow.specialty_id]
    ),
    /duplicate key value|unique constraint/i
  );

  // Rescheduling frees old slot and creates new linked appointment atomically
  const resched = await pg.query<{ reschedule_appointment_atomic: { newAppointmentId: string } }>(
    `SELECT public.reschedule_appointment_atomic($1::uuid, '2027-01-02'::date, '11:30'::time, '12:00'::time, $2::uuid, 'Patient requested shift')`,
    [apptId, adminUuid]
  );

  // Cancel the rescheduled appointment cleanly
  await pg.query(
    `SELECT public.cancel_appointment_atomic($1::uuid, $2::uuid, 'patient_portal', 'Travel delay')`,
    [resched.rows[0].reschedule_appointment_atomic.newAppointmentId, adminUuid]
  );

  // Old slot 11:00 is now bookable again!
  await pg.query(
    `SELECT public.book_appointment_atomic(
       $1::uuid, $2::uuid, $3::uuid, '2027-01-02'::date, '11:00'::time, '11:30'::time,
       'reception', 'confirmed', NULL, 'Rebooked Patient', '01099998888', '201099998888', NULL, 'en', 'Reopened slot'
     )`,
    [branchId, docRow.id, docRow.specialty_id]
  );

  // 3. Signed EMR encounter immutability & amendment trigger
  const encRes = await pg.query<{ id: string }>(
    `INSERT INTO public.clinical_encounters (patient_id, doctor_id, chief_complaint, clinical_notes, status, signed_at, signed_by)
     VALUES ($1, $2, 'Ear fullness', 'Otitis externa', 'signed', NOW(), $3)
     RETURNING id`,
    [patId, docRow.id, adminUuid]
  );
  const encId = encRes.rows[0].id;

  await assert.rejects(
    pg.query(`UPDATE public.clinical_encounters SET clinical_notes = 'Tampered note' WHERE id = $1`, [encId]),
    /immutable/i
  );
  await assert.rejects(
    pg.query(`DELETE FROM public.clinical_encounters WHERE id = $1`, [encId]),
    /cannot be deleted/i
  );

  await pg.query(
    `INSERT INTO public.clinical_record_amendments (encounter_id, author_profile_id, reason, amendment_text)
     VALUES ($1, $2, 'Clarification', 'Added topical ear drops precaution')`,
    [encId, adminUuid]
  );
  const encStatus = await pg.query<{ status: string }>('SELECT status FROM public.clinical_encounters WHERE id = $1', [encId]);
  assert.equal(encStatus.rows[0].status, 'amended');

  // 4. Atomic Invoice Creation, Payment, Refund & Daily Cash Reconciliation + Immutability
  const invCreated = await pg.query<{ create_invoice_atomic: { invoiceId: string; totalPiastres: number } }>(
    `SELECT public.create_invoice_atomic(
       $1::uuid, $2::uuid, NULL, 'EGP', 0, 0, 0,
       $3::jsonb, $4::uuid
     )`,
    [
      branchId,
      patId,
      JSON.stringify([{ descriptionEn: 'ENT Consultation', descriptionAr: 'كشف أنف وأذن', quantity: 1, unitPricePiastres: 50000 }]),
      adminUuid,
    ]
  );
  const invId = invCreated.rows[0].create_invoice_atomic.invoiceId;
  assert.equal(invCreated.rows[0].create_invoice_atomic.totalPiastres, 50000);

  await assert.rejects(
    pg.query(`SELECT public.record_payment_atomic($1::uuid, 'patient', 'cash', 60000, 'Too high', $2::uuid)`, [invId, adminUuid]),
    /exceeds/i
  );
  await pg.query(`SELECT public.record_payment_atomic($1::uuid, 'patient', 'cash', 30000, 'Partial cash', $2::uuid)`, [invId, adminUuid]);
  await assert.rejects(
    pg.query(`SELECT public.record_refund_atomic($1::uuid, 40000, 'cash', 'Over refund', $2::uuid, $2::uuid)`, [invId, adminUuid]),
    /exceeds/i
  );

  const todayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const closeRes = await pg.query<{ close_daily_cash_atomic: { expectedCashPiastres: number; variancePiastres: number } }>(
    `SELECT public.close_daily_cash_atomic($1::uuid, $2::date, 30000, 'Balanced', $3::uuid)`,
    [branchId, todayCairo, adminUuid]
  );
  assert.equal(closeRes.rows[0].close_daily_cash_atomic.expectedCashPiastres, 30000);
  assert.equal(closeRes.rows[0].close_daily_cash_atomic.variancePiastres, 0);

  await assert.rejects(pg.query('DELETE FROM public.payments'), /immutable/i);
  await assert.rejects(pg.query('DELETE FROM public.audit_logs'), /immutable/i);

  await pg.close();
});

test('PostgreSQL GRANTs + RLS strictly isolate anon, patient, doctor, receptionist, accountant, insurance_coordinator & storage objects', async () => {
  const pg = await createMigratedPostgres();
  const branchId = (await pg.query<{ id: string }>('SELECT id FROM public.branches LIMIT 1')).rows[0].id;
  const docs = (await pg.query<{ id: string; specialty_id: string }>('SELECT id, specialty_id FROM public.doctors ORDER BY id LIMIT 2')).rows;
  const doc1 = docs[0];
  const doc2 = docs[1];

  const uAdmin = '11111111-1111-4111-8111-111111111111';
  const uDoc1 = '33333333-3333-4333-8333-333333333333';
  const uRec = '44444444-4444-4444-8444-444444444444';
  const uAcc = '55555555-5555-4555-8555-555555555555';
  const uIns = '66666666-6666-4666-8666-666666666666';
  const uPat1 = '77777777-7777-4777-8777-777777777777';
  const uPat2 = '88888888-8888-4888-8888-888888888888';

  await createTestUser(pg, { id: uAdmin, email: 'admin@promed.test', nameEn: 'Admin', nameAr: 'مدير', roleCode: 'super_admin', branchId });
  await createTestUser(pg, { id: uDoc1, email: 'doc1@promed.test', nameEn: 'Doc1', nameAr: 'طبيب1', roleCode: 'doctor', branchId });
  await createTestUser(pg, { id: uRec, email: 'rec@promed.test', nameEn: 'Rec', nameAr: 'استقبال', roleCode: 'receptionist', branchId });
  await createTestUser(pg, { id: uAcc, email: 'acc@promed.test', nameEn: 'Acc', nameAr: 'محاسب', roleCode: 'accountant', branchId });
  await createTestUser(pg, { id: uIns, email: 'ins@promed.test', nameEn: 'Ins', nameAr: 'تأمين', roleCode: 'insurance_coordinator', branchId });
  await createTestUser(pg, { id: uPat1, email: 'pat1@promed.test', nameEn: 'Pat1', nameAr: 'مريض1', roleCode: 'patient', branchId });
  await createTestUser(pg, { id: uPat2, email: 'pat2@promed.test', nameEn: 'Pat2', nameAr: 'مريض2', roleCode: 'patient', branchId });

  await pg.query('UPDATE public.doctors SET profile_id = $1 WHERE id = $2', [uDoc1, doc1.id]);

  const pat1Id = (
    await pg.query<{ id: string }>(
      `INSERT INTO public.patients (patient_number, profile_id, branch_id, full_name, phone, phone_normalized)
       VALUES ('PRM-P-0001', $1, $2, 'Patient One', '0101', '20101') RETURNING id`,
      [uPat1, branchId]
    )
  ).rows[0].id;
  const pat2Id = (
    await pg.query<{ id: string }>(
      `INSERT INTO public.patients (patient_number, profile_id, branch_id, full_name, phone, phone_normalized)
       VALUES ('PRM-P-0002', $1, $2, 'Patient Two', '0102', '20102') RETURNING id`,
      [uPat2, branchId]
    )
  ).rows[0].id;

  // Assign pat1 to doc1, pat2 to doc2
  await pg.query(
    `INSERT INTO public.appointments (reference_code, branch_id, patient_id, doctor_id, specialty_id, appointment_date, start_time, end_time, status)
     VALUES
       ('PRM-2027-0001', $1, $2, $3, $4, '2027-03-01', '10:00', '10:30', 'confirmed'),
       ('PRM-2027-0002', $1, $5, $6, $7, '2027-03-01', '11:00', '11:30', 'confirmed')`,
    [branchId, pat1Id, doc1.id, doc1.specialty_id, pat2Id, doc2.id, doc2.specialty_id]
  );

  await pg.query(
    `INSERT INTO public.clinical_encounters (patient_id, doctor_id, chief_complaint, clinical_notes, status, signed_at, signed_by)
     VALUES
       ($1, $2, 'Assigned encounter', 'Secret note P1', 'signed', NOW(), $3),
       ($4, $5, 'Unassigned encounter', 'Secret note P2', 'signed', NOW(), $3)`,
    [pat1Id, doc1.id, uAdmin, pat2Id, doc2.id]
  );

  await pg.query(
    `INSERT INTO public.medical_attachments (patient_id, uploaded_by, category, bucket_id, object_path, original_filename, mime_type, size_bytes, sha256_hash)
     VALUES
       ($1, $2, 'clinical_report', 'medical-records', $3, 'report1.pdf', 'application/pdf', 1024, 'abc'),
       ($1, $2, 'insurance_card', 'insurance-docs', $4, 'card1.pdf', 'application/pdf', 1024, 'def'),
       ($5, $2, 'clinical_report', 'medical-records', $6, 'report2.pdf', 'application/pdf', 1024, 'ghi')`,
    [
      pat1Id,
      uAdmin,
      `${pat1Id}/clinical_report/doc1_report1.pdf`,
      `${pat1Id}/insurance_card/doc2_card1.pdf`,
      pat2Id,
      `${pat2Id}/clinical_report/doc3_report2.pdf`,
    ]
  );

  await pg.query(
    `INSERT INTO storage.objects (bucket_id, name, owner)
     VALUES
       ('medical-records', $1, $2),
       ('insurance-docs', $3, $2),
       ('medical-records', $4, $2)`,
    [
      `${pat1Id}/clinical_report/doc1_report1.pdf`,
      uAdmin,
      `${pat1Id}/insurance_card/doc2_card1.pdf`,
      `${pat2Id}/clinical_report/doc3_report2.pdf`,
    ]
  );

  const asRole = async <T>(role: 'anon' | 'authenticated', uid: string | null, fn: () => Promise<T>): Promise<T> => {
    await pg.exec('BEGIN');
    try {
      await pg.exec(`SET LOCAL ROLE ${role}`);
      if (uid) {
        await pg.query(`SELECT set_config('request.jwt.claim.sub', $1, TRUE)`, [uid]);
      } else {
        await pg.query(`SELECT set_config('request.jwt.claim.sub', '', TRUE)`);
      }
      const res = await fn();
      await pg.exec('ROLLBACK');
      return res;
    } catch (e) {
      await pg.exec('ROLLBACK');
      throw e;
    }
  };

  // ANON: Can read specialties, CANNOT read patients, encounters, audit_logs, or call service_role RPCs
  const anonSpecs = await asRole('anon', null, () => pg.query('SELECT id FROM public.specialties'));
  assert.equal(anonSpecs.rows.length, 6);
  await assert.rejects(asRole('anon', null, () => pg.query('SELECT id FROM public.patients')), /permission denied/i);
  await assert.rejects(asRole('anon', null, () => pg.query('SELECT id FROM public.clinical_encounters')), /permission denied/i);
  await assert.rejects(
    asRole('anon', null, () => pg.query(`SELECT public.consume_rate_limit('k', 5, 60)`)),
    /permission denied/i
  );

  // PATIENT 1: Sees ONLY pat1Id, zero encounters (internal notes), and ONLY own storage objects
  const pat1Rows = await asRole('authenticated', uPat1, () => pg.query<{ id: string }>('SELECT id FROM public.patients'));
  assert.deepEqual(pat1Rows.rows.map((r) => r.id), [pat1Id]);
  const pat1Encs = await asRole('authenticated', uPat1, () => pg.query('SELECT id FROM public.clinical_encounters'));
  assert.equal(pat1Encs.rows.length, 0);
  const pat1Storage = await asRole('authenticated', uPat1, () => pg.query<{ name: string }>('SELECT name FROM storage.objects'));
  assert.equal(pat1Storage.rows.length, 2);
  assert.ok(pat1Storage.rows.every((o) => o.name.startsWith(pat1Id)));

  // PATIENT 1 can update own preferred_language via profiles_self_update WITHOUT 42P17 recursion,
  // and CANNOT flip own mfa_enforced or escalate role!
  await asRole('authenticated', uPat1, () =>
    pg.query(`UPDATE public.profiles SET preferred_language = 'en' WHERE id = $1`, [uPat1])
  );
  await assert.rejects(
    asRole('authenticated', uPat1, () =>
      pg.query(`UPDATE public.profiles SET mfa_enforced = TRUE WHERE id = $1`, [uPat1])
    ),
    /administrators may modify/i
  );
  const roleUpdateRes = await asRole('authenticated', uPat1, () =>
    pg.query(`UPDATE public.user_roles SET role_id = (SELECT id FROM public.roles WHERE code = 'super_admin') WHERE profile_id = $1`, [uPat1])
  );
  assert.equal(roleUpdateRes.affectedRows ?? 0, 0);
  await assert.rejects(
    asRole('authenticated', uPat1, () =>
      pg.query(
        `INSERT INTO public.user_roles (profile_id, role_id, branch_id, is_primary)
         VALUES ($1, (SELECT id FROM public.roles WHERE code = 'super_admin'), $2, FALSE)`,
        [uPat1, branchId]
      )
    ),
    /row-level security/i
  );
  await assert.rejects(
    asRole('authenticated', uPat1, () => pg.query(`SELECT public.consume_rate_limit('k', 5, 60)`)),
    /permission denied/i
  );

  // DOCTOR 1: Sees ONLY assigned pat1Id + pat1 encounters + pat1 storage objects (NOT pat2Id!)
  const docPatients = await asRole('authenticated', uDoc1, () => pg.query<{ id: string }>('SELECT id FROM public.patients'));
  assert.deepEqual(docPatients.rows.map((r) => r.id), [pat1Id]);
  const docEncs = await asRole('authenticated', uDoc1, () => pg.query<{ patient_id: string }>('SELECT patient_id FROM public.clinical_encounters'));
  assert.deepEqual(docEncs.rows.map((r) => r.patient_id), [pat1Id]);
  const docStorage = await asRole('authenticated', uDoc1, () => pg.query<{ name: string }>('SELECT name FROM storage.objects'));
  assert.equal(docStorage.rows.length, 2);

  // RECEPTIONIST: Sees patients for registration, ZERO clinical encounters, ZERO clinical storage objects
  const recPatients = await asRole('authenticated', uRec, () => pg.query('SELECT id FROM public.patients'));
  assert.equal(recPatients.rows.length, 2);
  const recEncs = await asRole('authenticated', uRec, () => pg.query('SELECT id FROM public.clinical_encounters'));
  assert.equal(recEncs.rows.length, 0);
  const recStorage = await asRole('authenticated', uRec, () => pg.query('SELECT name FROM storage.objects'));
  assert.equal(recStorage.rows.length, 0);

  // ACCOUNTANT: ZERO clinical encounters, ZERO clinical storage objects
  const accEncs = await asRole('authenticated', uAcc, () => pg.query('SELECT id FROM public.clinical_encounters'));
  assert.equal(accEncs.rows.length, 0);
  const accStorage = await asRole('authenticated', uAcc, () => pg.query('SELECT name FROM storage.objects'));
  assert.equal(accStorage.rows.length, 0);

  // INSURANCE COORDINATOR: Sees insurance_card in storage, NEVER clinical_report
  const insStorage = await asRole('authenticated', uIns, () => pg.query<{ name: string }>('SELECT name FROM storage.objects'));
  assert.equal(insStorage.rows.length, 1);
  assert.ok(insStorage.rows[0].name.includes('/insurance_card/'));

  await pg.close();
});
