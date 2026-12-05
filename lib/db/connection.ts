import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { runMigrations } from './migrations';
import { ALL_PERMISSIONS, ROLE_DEFS, ROLE_PERMISSIONS_MAP } from '../auth/rbac';

const globalForDb = globalThis as unknown as {
  __promedDb?: DatabaseSync;
  __promedDbPath?: string;
};

export function resolveDbPath(): string {
  const configured = process.env.PROMED_DB_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
  }
  return path.resolve(process.cwd(), 'data', 'promed.db');
}

export function getDb(): DatabaseSync {
  const dbPath = resolveDbPath();
  if (globalForDb.__promedDb && globalForDb.__promedDbPath === dbPath) {
    return globalForDb.__promedDb;
  }

  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');

  runMigrations(db);
  seedInitialClinicData(db);

  globalForDb.__promedDb = db;
  globalForDb.__promedDbPath = dbPath;
  return db;
}

export function createIsolatedMemoryDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  runMigrations(db);
  seedInitialClinicData(db);
  return db;
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore secondary rollback errors
    }
    throw err;
  }
}

export function seedInitialClinicData(db: DatabaseSync): void {
  const orgCount = (db.prepare('SELECT COUNT(*) as cnt FROM organizations').get() as { cnt: number }).cnt;
  if (orgCount === 0) {
    db.prepare(
      `INSERT INTO organizations (code, name_en, name_ar, legal_name) VALUES (?, ?, ?, ?)`
    ).run('PROMED', 'Promed Clinics', 'عيادات بروميد التخصصية', 'Promed Clinics — Hurghada');

    const org = db.prepare('SELECT id FROM organizations WHERE code = ?').get('PROMED') as { id: number };
    db.prepare(
      `INSERT INTO branches (organization_id, code, name_en, name_ar, address_en, address_ar, city, governorate, country, timezone, phone_primary, phone_secondary, email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      org.id,
      'HRG-MAIN',
      'Hurghada Main Clinic',
      'الفرع الرئيسي — الغردقة',
      'El-Nasr Street, Hurghada, Red Sea, Egypt',
      'شارع النصر، الغردقة، البحر الأحمر، مصر',
      'Hurghada',
      'Red Sea',
      'Egypt',
      'Africa/Cairo',
      '010 25326395',
      '010 05802003',
      'info@promedclinics.com'
    );
  }

  // Seed RBAC roles and permissions idempotently
  for (const r of ROLE_DEFS) {
    db.prepare(
      `INSERT OR IGNORE INTO roles (code, name_en, name_ar, description) VALUES (?, ?, ?, ?)`
    ).run(r.code, r.name_en, r.name_ar, r.description);
  }
  for (const p of ALL_PERMISSIONS) {
    db.prepare(
      `INSERT OR IGNORE INTO permissions (code, module, description) VALUES (?, ?, ?)`
    ).run(p.code, p.module, p.description);
  }
  for (const [roleCode, permCodes] of Object.entries(ROLE_PERMISSIONS_MAP)) {
    const roleRow = db.prepare('SELECT id FROM roles WHERE code = ?').get(roleCode) as { id: number } | undefined;
    if (!roleRow) continue;
    for (const permCode of permCodes) {
      const permRow = db.prepare('SELECT id FROM permissions WHERE code = ?').get(permCode) as
        | { id: number }
        | undefined;
      if (!permRow) continue;
      db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)').run(
        roleRow.id,
        permRow.id
      );
    }
  }

  // Seed centrally editable clinic settings (flagged pending_confirmation where client verification is needed)
  const defaultSettings: Array<{
    key: string;
    value: string;
    category: string;
    label_en: string;
    label_ar: string;
    verification_status: 'pending_confirmation' | 'confirmed';
    is_public: number;
  }> = [
    {
      key: 'clinic_name_ar',
      value: 'عيادات بروميد التخصصية',
      category: 'identity',
      label_en: 'Clinic Name (Arabic)',
      label_ar: 'اسم العيادة (عربي)',
      verification_status: 'confirmed',
      is_public: 1,
    },
    {
      key: 'clinic_name_en',
      value: 'Promed Clinics',
      category: 'identity',
      label_en: 'Clinic Name (English)',
      label_ar: 'اسم العيادة (إنجليزي)',
      verification_status: 'confirmed',
      is_public: 1,
    },
    {
      key: 'clinic_tagline_ar',
      value: 'عناية من القلب .. لصحة أفضل',
      category: 'identity',
      label_en: 'Clinic Slogan (Arabic)',
      label_ar: 'الشعار (عربي)',
      verification_status: 'confirmed',
      is_public: 1,
    },
    {
      key: 'clinic_tagline_en',
      value: 'Care from the Heart .. For Better Health',
      category: 'identity',
      label_en: 'Clinic Slogan (English)',
      label_ar: 'الشعار (إنجليزي)',
      verification_status: 'confirmed',
      is_public: 1,
    },
    {
      key: 'phone_primary',
      value: '010 25326395',
      category: 'contact',
      label_en: 'Primary Phone Number (Confirm Validity)',
      label_ar: 'رقم الهاتف الأساسي (يتطلب تأكيد الإدارة)',
      verification_status: 'pending_confirmation',
      is_public: 1,
    },
    {
      key: 'phone_secondary',
      value: '010 05802003',
      category: 'contact',
      label_en: 'Secondary Phone Number (Confirm Validity)',
      label_ar: 'رقم الهاتف الثانوي (يتطلب تأكيد الإدارة)',
      verification_status: 'pending_confirmation',
      is_public: 1,
    },
    {
      key: 'whatsapp_number',
      value: '201025326395',
      category: 'contact',
      label_en: 'WhatsApp Number (International Format)',
      label_ar: 'رقم الواتساب (بالصيغة الدولية)',
      verification_status: 'pending_confirmation',
      is_public: 1,
    },
    {
      key: 'email_public',
      value: 'info@promedclinics.com',
      category: 'contact',
      label_en: 'Public Clinic Email (Confirm Mailbox)',
      label_ar: 'البريد الإلكتروني الرسمي (يتطلب تأكيد الإدارة)',
      verification_status: 'pending_confirmation',
      is_public: 1,
    },
    {
      key: 'address_en',
      value: 'El-Nasr Street, Hurghada, Red Sea, Egypt',
      category: 'location',
      label_en: 'Clinic Address (English)',
      label_ar: 'عنوان العيادة (إنجليزي)',
      verification_status: 'pending_confirmation',
      is_public: 1,
    },
    {
      key: 'address_ar',
      value: 'شارع النصر، الغردقة، البحر الأحمر، مصر',
      category: 'location',
      label_en: 'Clinic Address (Arabic)',
      label_ar: 'عنوان العيادة (عربي)',
      verification_status: 'pending_confirmation',
      is_public: 1,
    },
    {
      key: 'working_hours_en',
      value: 'Working hours to be confirmed by clinic administration',
      category: 'operations',
      label_en: 'Working Hours (English)',
      label_ar: 'ساعات العمل (إنجليزي)',
      verification_status: 'pending_confirmation',
      is_public: 1,
    },
    {
      key: 'working_hours_ar',
      value: 'ساعات العمل قيد التأكيد من إدارة العيادة',
      category: 'operations',
      label_en: 'Working Hours (Arabic)',
      label_ar: 'ساعات العمل (عربي)',
      verification_status: 'pending_confirmation',
      is_public: 1,
    },
    {
      key: 'cancellation_notice_hours',
      value: '12',
      category: 'policy',
      label_en: 'Minimum Cancellation Notice (Hours)',
      label_ar: 'الحد الأدنى لإشعار الإلغاء (ساعات)',
      verification_status: 'confirmed',
      is_public: 1,
    },
    {
      key: 'primary_currency',
      value: 'EGP',
      category: 'finance',
      label_en: 'Primary Currency',
      label_ar: 'العملة الأساسية',
      verification_status: 'confirmed',
      is_public: 1,
    },
  ];

  for (const s of defaultSettings) {
    db.prepare(
      `INSERT OR IGNORE INTO clinic_settings (key, value, category, label_en, label_ar, verification_status, is_public)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(s.key, s.value, s.category, s.label_en, s.label_ar, s.verification_status, s.is_public);
  }

  // Seed the 6 verified specialties from the Promed Clinics banner
  const specCount = (db.prepare('SELECT COUNT(*) as cnt FROM specialties').get() as { cnt: number }).cnt;
  if (specCount === 0) {
    const branch = db.prepare('SELECT id FROM branches WHERE code = ?').get('HRG-MAIN') as { id: number };
    const initialSpecialties = [
      {
        slug: 'obstetrics-gynecology',
        name_en: 'Obstetrics & Gynecology',
        name_ar: 'عيادة أمراض النساء والتوليد',
        short_desc_en: 'Women’s health consultations, prenatal follow-up, and gynecological care.',
        short_desc_ar: 'استشارات صحة المرأة، متابعة الحمل، والرعاية النسائية التخصصية.',
        overview_en:
          'Dedicated outpatient obstetrics and gynecology consultations tailored for local residents and international visitors in Hurghada. Specific clinical procedures and equipment listings are configured by clinic administration.',
        overview_ar:
          'استشارات متخصصة في أمراض النساء والتوليد ومتابعة الحمل للمقيمين والزائرين في الغردقة، مع تحديث قائمة الخدمات والفحوصات عبر إدارة العيادة.',
        icon_key: 'baby',
        display_order: 1,
        serviceCode: 'OBGYN-CONS',
        serviceEn: 'Outpatient Ob/Gyn Consultation',
        serviceAr: 'كشف عيادة النساء والتوليد',
      },
      {
        slug: 'ent',
        name_en: 'ENT (Ear, Nose & Throat)',
        name_ar: 'عيادة الأنف والأذن والحنجرة',
        short_desc_en: 'Evaluation and outpatient care for ear, sinus, throat, and diving-related ear complaints.',
        short_desc_ar: 'تشخيص وعلاج أمراض الأذن والأنف والحنجرة ومشكلات الأذن المرتبطة بالسباحة والغوص.',
        overview_en:
          'Outpatient otolaryngology consultations serving Hurghada families and travelers, including ear, nasal, and throat evaluations.',
        overview_ar:
          'عيادة الأنف والأذن والحنجرة لتقييم وعلاج الحالات الحادة والمزمنة للبالغين والأطفال.',
        icon_key: 'ear',
        display_order: 2,
        serviceCode: 'ENT-CONS',
        serviceEn: 'Outpatient ENT Consultation',
        serviceAr: 'كشف عيادة الأنف والأذن والحنجرة',
      },
      {
        slug: 'internal-medicine',
        name_en: 'Internal Medicine',
        name_ar: 'عيادة أمراض الباطنة',
        short_desc_en: 'Adult general medicine, chronic condition follow-up, and acute medical evaluation.',
        short_desc_ar: 'رعاية الباطنة للبالغين، متابعة الأمراض المزمنة، والتقييم الطبي الشامل.',
        overview_en:
          'Comprehensive adult internal medicine consultations, acute illness assessment, chronic disease follow-up, and coordinated laboratory evaluation.',
        overview_ar:
          'استشارات أمراض الباطنة للبالغين ومتابعة الحالات المزمنة والحادة بالتكامل مع معمل التحاليل.',
        icon_key: 'stethoscope',
        display_order: 3,
        serviceCode: 'INT-CONS',
        serviceEn: 'Internal Medicine Consultation',
        serviceAr: 'كشف عيادة الباطنة',
      },
      {
        slug: 'pediatrics',
        name_en: 'Pediatrics',
        name_ar: 'عيادة طب الأطفال',
        short_desc_en: 'Compassionate pediatric medical consultations, growth checks, and childhood illness care.',
        short_desc_ar: 'رعاية طبية متكاملة للأطفال، متابعة النمو، وعلاج الأمراض الشائعة لدى الأطفال.',
        overview_en:
          'Family-centered pediatric consultations for infants, children, and adolescents, including acute care and follow-up visits.',
        overview_ar:
          'عيادة طب الأطفال لتشخيص وعلاج أمراض الأطفال ومتابعة التطور الصحي في بيئة هادئة ومناسبة للأسرة.',
        icon_key: 'heart-handshake',
        display_order: 4,
        serviceCode: 'PED-CONS',
        serviceEn: 'Pediatric Consultation',
        serviceAr: 'كشف عيادة طب الأطفال',
      },
      {
        slug: 'nutrition-dietetics',
        name_en: 'Therapeutic Nutrition & Dietetics',
        name_ar: 'عيادة التغذية العلاجية',
        short_desc_en: 'Evidence-based clinical nutrition plans supporting metabolic health and recovery.',
        short_desc_ar: 'خطط تغذية علاجية مبنية على التقييم الطبي لدعم الصحة العامة والتعافي.',
        overview_en:
          'Clinical dietetics and therapeutic nutrition consultations supporting individualized dietary plans coordinated with internal medicine and laboratory data.',
        overview_ar:
          'استشارات التغذية العلاجية لوضع برامج غذائية مخصصة متوافقة مع الحالة الصحية ونتائج التحاليل.',
        icon_key: 'apple',
        display_order: 5,
        serviceCode: 'NUT-CONS',
        serviceEn: 'Therapeutic Nutrition Consultation',
        serviceAr: 'استشارة التغذية العلاجية',
      },
      {
        slug: 'medical-laboratory',
        name_en: 'Medical Laboratory',
        name_ar: 'معمل التحاليل الطبية',
        short_desc_en: 'Diagnostic blood and clinical laboratory testing coordinated with your physician.',
        short_desc_ar: 'إجراء التحاليل الطبية التشخيصية بالتنسيق المباشر مع أطباء العيادات.',
        overview_en:
          'On-site medical laboratory supporting outpatient consultations and physician-ordered diagnostic testing. Specific test panels and tariffs are maintained by clinic administration.',
        overview_ar:
          'معمل التحاليل الطبية لخدمة مرضى العيادات وتوفير نتائج التحاليل المطلوبة من الأطباء، مع تحديث قائمة الفحوصات والأسعار عبر الإدارة.',
        icon_key: 'flask-conical',
        display_order: 6,
        serviceCode: 'LAB-PANEL',
        serviceEn: 'Laboratory Sample Collection & Testing',
        serviceAr: 'سحب وإجراء التحاليل الطبية',
      },
    ];

    for (const sp of initialSpecialties) {
      const res = db
        .prepare(
          `INSERT INTO specialties (slug, name_en, name_ar, short_desc_en, short_desc_ar, overview_en, overview_ar, icon_key, display_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          sp.slug,
          sp.name_en,
          sp.name_ar,
          sp.short_desc_en,
          sp.short_desc_ar,
          sp.overview_en,
          sp.overview_ar,
          sp.icon_key,
          sp.display_order
        );
      const specialtyId = Number(res.lastInsertRowid);

      db.prepare(
        `INSERT INTO services (specialty_id, code, name_en, name_ar, service_type, default_price_piastres, currency, duration_minutes)
         VALUES (?, ?, ?, ?, ?, ?, 'EGP', 30)`
      ).run(
        specialtyId,
        sp.serviceCode,
        sp.serviceEn,
        sp.serviceAr,
        sp.slug === 'medical-laboratory' ? 'lab_test' : 'consultation',
        0
      );

      // Seed configurable clinic duty schedule slot (marked is_verified_profile=0 so no fake doctor identities are published)
      const docRes = db
        .prepare(
          `INSERT INTO doctors (branch_id, specialty_id, slug, display_name_en, display_name_ar, title_en, title_ar, languages_spoken, consultation_fee_piastres, slot_duration_minutes, is_verified_profile, is_publicly_listed, bio_en, bio_ar)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 30, 0, 1, ?, ?)`
        )
        .run(
          branch.id,
          specialtyId,
          `duty-${sp.slug}`,
          `${sp.name_en} — Duty Specialist`,
          `${sp.name_ar} — الطبيب المناوب`,
          'Specialty Clinic Schedule (Admin Configurable)',
          'جدول العيادة التخصصية (قابل للتعديل من الإدارة)',
          'Arabic, English',
          'Clinician name, verified qualifications, and exact shift hours are configured by Promed Clinics administration.',
          'يتم تحديث اسم الطبيب والمؤهلات المعتمدة وساعات العمل الدقيقة من خلال لوحة إدارة عيادات بروميد.'
        );
      const doctorId = Number(docRes.lastInsertRowid);

      // Standard clinic availability Sat–Thu (days 0..4,6) 10:00-20:00 so appointment engine functions deterministically
      for (const dow of [0, 1, 2, 3, 4, 6]) {
        db.prepare(
          `INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, is_active)
           VALUES (?, ?, '10:00', '20:00', 30, 1)`
        ).run(doctorId, dow);
      }
    }
  }

  // Seed Financial Categories
  const catCount = (db.prepare('SELECT COUNT(*) as cnt FROM financial_categories').get() as { cnt: number }).cnt;
  if (catCount === 0) {
    const categories = [
      ['INC-CONS', 'Consultation Fees', 'رسوم الكشوفات', 'income'],
      ['INC-PROC', 'Clinical Procedures', 'الإجراءات الطبية', 'income'],
      ['INC-LAB', 'Laboratory Services', 'خدمات المعمل', 'income'],
      ['INC-INS', 'Insurance Settlements', 'تسويات التأمين', 'income'],
      ['EXP-SUP', 'Medical & Lab Supplies', 'مستلزمات طبية ومعملية', 'expense'],
      ['EXP-UTL', 'Facility & Utilities', 'تشغيل ومرافق العيادة', 'expense'],
      ['EXP-STF', 'Staff & Honoraria', 'رواتب ومستحقات', 'expense'],
    ];
    for (const [code, name_en, name_ar, kind] of categories) {
      db.prepare(
        'INSERT INTO financial_categories (code, name_en, name_ar, kind) VALUES (?, ?, ?, ?)'
      ).run(code, name_en, name_ar, kind);
    }
  }

  // Seed Notification Templates (AR & EN)
  const tplCount = (db.prepare('SELECT COUNT(*) as cnt FROM notification_templates').get() as { cnt: number }).cnt;
  if (tplCount === 0) {
    const templates = [
      [
        'APPT_CONFIRMATION',
        'whatsapp',
        'Promed Clinics Appointment Confirmation',
        'تأكيد حجز موعد — عيادات بروميد',
        'Hello {{patient_name}}, your appointment at Promed Clinics ({{specialty}}) on {{date}} at {{time}} is confirmed. Reference: {{reference}}.',
        'مرحباً {{patient_name}}، تم تأكيد موعدك في عيادات بروميد التخصصية ({{specialty}}) بتاريخ {{date}} الساعة {{time}}. رقم المرجع: {{reference}}.',
      ],
      [
        'APPT_REMINDER',
        'whatsapp',
        'Promed Clinics Appointment Reminder',
        'تذكير بموعدك — عيادات بروميد',
        'Reminder: You have an upcoming visit at Promed Clinics Hurghada on {{date}} at {{time}}. Ref: {{reference}}.',
        'تذكير: لديك موعد قادم في عيادات بروميد الغردقة بتاريخ {{date}} الساعة {{time}}. المرجع: {{reference}}.',
      ],
      [
        'APPT_CANCELLATION',
        'email',
        'Appointment Cancellation Notice — Promed Clinics',
        'إشعار إلغاء موعد — عيادات بروميد',
        'Dear {{patient_name}}, your appointment ({{reference}}) scheduled for {{date}} at {{time}} has been cancelled. Contact us to rebook.',
        'عزيزي/عزيزتي {{patient_name}}، تم إلغاء موعدك رقم {{reference}} المقرر بتاريخ {{date}} الساعة {{time}}. يسعدنا مساعدتك في تحديد موعد بديل.',
      ],
      [
        'INSURANCE_DOCS_REQUEST',
        'email',
        'Insurance Documentation Request — Promed Clinics International Desk',
        'طلب مستندات التأمين — مكتب المرضى الدوليين',
        'Dear {{patient_name}}, to coordinate your insurance coverage for claim/case {{reference}}, please provide your passport/ID copy and insurance policy certificate.',
        'عزيزي/عزيزتي {{patient_name}}، لاستكمال تنسيق التغطية التأمينية للملف {{reference}}، يرجى إرسال صورة جواز السفر ووثيقة التأمين.',
      ],
      [
        'CLAIM_STATUS_UPDATE',
        'email',
        'Insurance Claim Status Update — Promed Clinics',
        'تحديث حالة مطالبة التأمين — عيادات بروميد',
        'Claim {{reference}} status has been updated to: {{status}}. Please contact our International Patient & Insurance Desk for details.',
        'تم تحديث حالة مطالبة التأمين رقم {{reference}} إلى: {{status}}. للتفاصيل يرجى التواصل مع قسم التأمين.',
      ],
    ];
    for (const [code, channel, subjEn, subjAr, bodyEn, bodyAr] of templates) {
      db.prepare(
        `INSERT INTO notification_templates (code, channel, subject_en, subject_ar, body_en, body_ar)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(code, channel, subjEn, subjAr, bodyEn, bodyAr);
    }
  }

  // Seed transparent, non-fabricated FAQs and educational health articles
  const faqCount = (db.prepare('SELECT COUNT(*) as cnt FROM faqs').get() as { cnt: number }).cnt;
  if (faqCount === 0) {
    const faqs = [
      [
        'appointments',
        'How do I book an appointment at Promed Clinics?',
        'كيف يمكنني حجز موعد في عيادات بروميد؟',
        'You can request an appointment directly online through our Appointments page by choosing the medical specialty, available slot, and entering your contact details, or by calling our reception desk.',
        'يمكنك حجز موعد مباشرة عبر صفحة المواعيد باختيار التخصص الطبي والوقت المتاح وإدخال بيانات التواصل، أو عبر الاتصال بالاستقبال.',
        1,
      ],
      [
        'international',
        'Do you accept international travel or medical insurance?',
        'هل تقبل العيادة التأمين الطبي الدولي وتأمين السفر؟',
        'Our International Patient Desk assists international visitors with medical documentation for reimbursement and coordinates direct billing where a verified insurer agreement or Guarantee of Payment (GOP) is in place. Always bring your passport and insurance policy documents.',
        'يساعد مكتب المرضى الدوليين الزائرين في تجهيز التقارير والفواتير الطبية اللازمة للاسترداد المالي، كما ينسق الفوترة المباشرة في حال وجود موافقة مسبقة أو تعاقد معتمد مع شركة التأمين.',
        2,
      ],
      [
        'languages',
        'What languages are supported at Promed Clinics?',
        'ما اللغات المتاحة للتواصل في العيادة؟',
        'Both Arabic and English are supported across our reception, international patient coordination, and digital booking platform.',
        'نوفر الخدمة باللغتين العربية والإنجليزية في الاستقبال، ومكتب تنسيق المرضى الدوليين، ومنصة الحجز الإلكتروني.',
        3,
      ],
      [
        'laboratory',
        'Can I receive laboratory test results electronically?',
        'هل يمكنني استلام نتائج التحاليل الطبية إلكترونياً؟',
        'Yes. Once laboratory results are reviewed by your physician, authorized reports can be accessed through the Patient Portal or requested from reception.',
        'نعم، بعد مراجعة نتائج التحاليل واعتمادها من الطبيب المختص، يمكن الاطلاع على التقارير المصرح بها عبر بوابة المريض أو الاستقبال.',
        4,
      ],
    ];
    for (const [category, qEn, qAr, aEn, aAr, order] of faqs) {
      db.prepare(
        `INSERT INTO faqs (category, question_en, question_ar, answer_en, answer_ar, display_order)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(category, qEn, qAr, aEn, aAr, order);
    }
  }

  const artCount = (db.prepare('SELECT COUNT(*) as cnt FROM articles').get() as { cnt: number }).cnt;
  if (artCount === 0) {
    const specs = db.prepare('SELECT id, slug FROM specialties').all() as Array<{ id: number; slug: string }>;
    const specMap = new Map(specs.map((s) => [s.slug, s.id]));

    const articles = [
      [
        'preparing-for-clinic-visit-hurghada',
        specMap.get('internal-medicine') ?? null,
        'Preparing for Your Outpatient Clinic Visit in Hurghada',
        'كيف تستعد لزيارتك الطبية في عيادات بروميد الغردقة',
        'A practical checklist for local residents and travelers visiting an outpatient medical clinic, including medication lists and insurance documentation.',
        'قائمة إرشادية عملية للمقيمين والزائرين قبل زيارة العيادات التخصصية، تشمل الأدوية الحالية ومستندات التأمين.',
        'Bringing a clear list of your current medications, known allergies, prior laboratory reports, and identification (or passport and travel insurance policy for international visitors) helps your physician evaluate your health safely and efficiently. This general guidance does not replace individualized medical advice.',
        'يساعد إحضار قائمة بالأدوية الحالية والحساسيات المعروفة والتقارير المخبرية السابقة وبطاقة الهوية أو جواز السفر ووثيقة التأمين الطبي للزائرين في تسريع التقييم الطبي الآمن. هذه الإرشادات للتوعية العامة ولا تغني عن الاستشارة الطبية المباشرة.',
      ],
      [
        'travel-ear-care-red-sea',
        specMap.get('ent') ?? null,
        'Ear Care Guidance for Swimmers and Divers in the Red Sea',
        'إرشادات العناية بالأذن لمحبي السباحة والغوص في البحر الأحمر',
        'General preventive tips on drying ears after water activities and when to seek an ENT evaluation.',
        'نصائح وقائية عامة للعناية بالأذن بعد السباحة ومتى يُنصح بمراجعة طبيب الأنف والأذن والحنجرة.',
        'If you experience persistent ear fullness, pain, hearing changes, or discharge after swimming or diving, avoid inserting cotton swabs or ear drops without medical advice and schedule an outpatient ENT examination.',
        'عند الشعور بامتلاء مستمر أو ألم أو تغير في السمع بعد السباحة أو الغوص، تجنب استخدام أعواد القطن أو القطرات دون استشارة طبية واحجز تقييماً في عيادة الأنف والأذن والحنجرة.',
      ],
      [
        'understanding-international-medical-reimbursement',
        specMap.get('medical-laboratory') ?? null,
        'How Medical Documentation Supports Travel Insurance Reimbursement',
        'كيف تدعم التقارير الطبية إجراءات استرداد التأمين الدولي',
        'Understanding the invoices, clinical summaries, prescriptions, and lab reports international insurers commonly request.',
        'تعرف على المستندات الطبية والفواتير التفصيلية التي تطلبها شركات التأمين الدولي لإتمام المطالبات.',
        'Most international health and travel insurers ask for an itemized clinic invoice, physician consultation summary with diagnosis, prescriptions, and laboratory results. Always verify coverage directly with your insurer or our International Patient Desk before non-emergency procedures.',
        'تطلب معظم شركات التأمين الدولي فاتورة مفصلة وتقريراً طبياً يتضمن التشخيص والروشتة ونتائج التحاليل. يُنصح دائماً بالتحقق من التغطية التأمينية مسبقاً مع شركة التأمين أو مكتب المرضى الدوليين.',
      ],
    ];

    for (const [slug, specId, tEn, tAr, sEn, sAr, cEn, cAr] of articles) {
      db.prepare(
        `INSERT INTO articles (slug, specialty_id, title_en, title_ar, summary_en, summary_ar, content_en, content_ar)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(slug, specId, tEn, tAr, sEn, sAr, cEn, cAr);
    }
  }
}
