import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsolatedMemoryDb } from '../db/connection';
import { hashPassword, signSessionToken, verifyPassword, verifySessionToken } from '../auth/crypto';
import {
  canAccessPatientAttachment,
  canDoctorAccessPatient,
  hasPermission,
  loadAuthenticatedUser,
} from '../auth/rbac';

test('password hashing and HMAC session tokens verify safely', () => {
  const hash = hashPassword('PromedClinic!2026');
  assert.equal(verifyPassword('PromedClinic!2026', hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);

  const token = signSessionToken({ uid: 42, email: 'doc@promedclinics.com', role: 'doctor' });
  const parsed = verifySessionToken(token);
  assert.equal(parsed?.uid, 42);
  assert.equal(verifySessionToken(token + 'tamper'), null);
});

test('RBAC isolates receptionist, accountant, doctor, and patient permissions properly', () => {
  const db = createIsolatedMemoryDb();
  const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
  const roles = Object.fromEntries(
    (db.prepare('SELECT id, code FROM roles').all() as Array<{ id: number; code: string }>).map((r) => [
      r.code,
      r.id,
    ])
  );

  const recId = Number(
    db
      .prepare(
        `INSERT INTO users (branch_id, role_id, email, full_name_en, full_name_ar, password_hash)
         VALUES (?, ?, 'rec@promed.test', 'Receptionist', 'استقبال', ?)`
      )
      .run(branch.id, roles.receptionist, hashPassword('Pass123!'))
      .lastInsertRowid
  );
  const accId = Number(
    db
      .prepare(
        `INSERT INTO users (branch_id, role_id, email, full_name_en, full_name_ar, password_hash)
         VALUES (?, ?, 'acc@promed.test', 'Accountant', 'محاسب', ?)`
      )
      .run(branch.id, roles.accountant, hashPassword('Pass123!'))
      .lastInsertRowid
  );
  const docUserId = Number(
    db
      .prepare(
        `INSERT INTO users (branch_id, role_id, email, full_name_en, full_name_ar, password_hash)
         VALUES (?, ?, 'doc@promed.test', 'Doctor', 'طبيب', ?)`
      )
      .run(branch.id, roles.doctor, hashPassword('Pass123!'))
      .lastInsertRowid
  );
  const patUserId = Number(
    db
      .prepare(
        `INSERT INTO users (branch_id, role_id, email, full_name_en, full_name_ar, password_hash)
         VALUES (?, ?, 'pat@promed.test', 'Patient', 'مريض', ?)`
      )
      .run(branch.id, roles.patient, hashPassword('Pass123!'))
      .lastInsertRowid
  );

  const doc = db.prepare('SELECT id, specialty_id FROM doctors LIMIT 1').get() as {
    id: number;
    specialty_id: number;
  };
  db.prepare('UPDATE doctors SET user_id = ? WHERE id = ?').run(docUserId, doc.id);

  const p1Id = Number(
    db
      .prepare(
        `INSERT INTO patients (patient_number, user_id, branch_id, full_name, phone, phone_normalized)
         VALUES ('PRM-P-1', ?, ?, 'Assigned Patient', '0101', '20101')`
      )
      .run(patUserId, branch.id)
      .lastInsertRowid
  );
  const p2Id = Number(
    db
      .prepare(
        `INSERT INTO patients (patient_number, branch_id, full_name, phone, phone_normalized)
         VALUES ('PRM-P-2', ?, 'Unassigned Patient', '0102', '20102')`
      )
      .run(branch.id)
      .lastInsertRowid
  );

  db.prepare(
    `INSERT INTO appointments (reference_code, branch_id, patient_id, doctor_id, specialty_id, appointment_date, start_time, end_time, status)
     VALUES ('PRM-R1', ?, ?, ?, ?, '2027-01-05', '10:00', '10:30', 'confirmed')`
  ).run(branch.id, p1Id, doc.id, doc.specialty_id);

  const receptionist = loadAuthenticatedUser(db, recId)!;
  const accountant = loadAuthenticatedUser(db, accId)!;
  const doctor = loadAuthenticatedUser(db, docUserId)!;
  const patient = loadAuthenticatedUser(db, patUserId)!;

  // Receptionist cannot read/write clinical EMR or download clinical attachments
  assert.equal(hasPermission(receptionist, 'appointments:write'), true);
  assert.equal(hasPermission(receptionist, 'emr:read'), false);
  assert.equal(canAccessPatientAttachment(db, receptionist, p1Id, 'clinical_report'), false);

  // Accountant cannot read/write EMR or admin settings
  assert.equal(hasPermission(accountant, 'billing:reconcile'), true);
  assert.equal(hasPermission(accountant, 'emr:read'), false);

  // Doctor can access assigned patient p1Id but NOT unassigned p2Id
  assert.equal(canDoctorAccessPatient(db, doctor, p1Id), true);
  assert.equal(canDoctorAccessPatient(db, doctor, p2Id), false);
  assert.equal(canAccessPatientAttachment(db, doctor, p1Id, 'clinical_report'), true);
  assert.equal(canAccessPatientAttachment(db, doctor, p2Id, 'clinical_report'), false);

  // Patient can access only own attachments
  assert.equal(canAccessPatientAttachment(db, patient, p1Id, 'lab_result'), true);
  assert.equal(canAccessPatientAttachment(db, patient, p2Id, 'lab_result'), false);
});
