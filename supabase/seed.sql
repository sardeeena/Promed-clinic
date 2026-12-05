-- Authoritative Clean Seed for Promed Clinics — عيادات بروميد التخصصية
-- Contains zero fake patients, zero fabricated doctors, zero fake insurer partnerships, and zero test PHI.

INSERT INTO public.organizations (code, name_en, name_ar, default_currency, default_timezone)
VALUES (
  'PROMED',
  'Promed Clinics',
  'عيادات بروميد التخصصية',
  'EGP',
  'Africa/Cairo'
)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.branches (
  organization_id, code, name_en, name_ar, address_en, address_ar,
  phone_primary, phone_secondary, whatsapp_number, email, timezone
)
SELECT
  id,
  'HRG-MAIN',
  'Promed Clinics — Hurghada (El-Nasr Street)',
  'عيادات بروميد التخصصية — الغردقة (شارع النصر)',
  'El-Nasr Street, Hurghada, Red Sea, Egypt',
  'شارع النصر، الغردقة، البحر الأحمر، مصر',
  '01025326395',
  '01005802003',
  '201025326395',
  'info@promedclinics.com',
  'Africa/Cairo'
FROM public.organizations
WHERE code = 'PROMED'
ON CONFLICT (code) DO NOTHING;

-- Roles (7 roles)
INSERT INTO public.roles (code, name_en, name_ar, description, is_staff_role)
VALUES
  ('super_admin', 'Super Administrator', 'مدير النظام الأعلى', 'Full clinic governance, security, RBAC & audit access', TRUE),
  ('clinic_manager', 'Clinic Manager', 'مدير العيادة', 'Operations, scheduling, financial reporting, CMS & staff supervision', TRUE),
  ('receptionist', 'Receptionist / Front Desk', 'الاستقبال وحجز المواعيد', 'Scheduling, patient check-in, registration, and front-desk receipts without EMR access', TRUE),
  ('doctor', 'Medical Doctor', 'طبيب', 'Assigned patient EMR, diagnoses, prescriptions, and lab orders', TRUE),
  ('accountant', 'Accountant / Cashier', 'المحاسب والخزينة', 'Invoices, payments, refunds, expenses, cash closing without clinical notes access', TRUE),
  ('insurance_coordinator', 'Insurance & International Coordinator', 'منسق التأمين والمرضى الدوليين', 'Insurance eligibility, GOP, claims, and international desk coordination', TRUE),
  ('patient', 'Patient Portal User', 'مريض', 'Self-service access strictly to own appointments, prescriptions, labs & documents', FALSE)
ON CONFLICT (code) DO NOTHING;

-- Permissions (28 granular permissions)
INSERT INTO public.permissions (code, module, description)
VALUES
  ('dashboard:view', 'dashboard', 'View clinic operational KPI dashboard'),
  ('appointments:read', 'appointments', 'View appointments and waiting list'),
  ('appointments:write', 'appointments', 'Create, reschedule, cancel, and check in appointments'),
  ('patients:read', 'patients', 'Search and view patient demographics'),
  ('patients:write', 'patients', 'Create and update patient files'),
  ('emr:read', 'emr', 'View clinical encounters, diagnoses, and medical histories'),
  ('emr:write', 'emr', 'Create clinical encounters and immutable clinical amendments'),
  ('prescriptions:write', 'emr', 'Issue and print medical prescriptions'),
  ('lab:order', 'emr', 'Create laboratory test orders'),
  ('lab:results_write', 'emr', 'Record and upload laboratory results'),
  ('attachments:read', 'attachments', 'Download private medical or identity attachments'),
  ('attachments:write', 'attachments', 'Upload private medical or identity attachments'),
  ('doctors:read', 'doctors', 'View doctor profiles and schedules'),
  ('doctors:manage', 'doctors', 'Create/verify doctors, shifts, and leaves'),
  ('billing:read', 'finance', 'View invoices and payment receipts'),
  ('billing:write', 'finance', 'Issue invoices and record payments'),
  ('billing:refund', 'finance', 'Approve discounts and process refunds'),
  ('billing:reconcile', 'finance', 'Perform daily cash closing and revenue reconciliation'),
  ('expenses:write', 'finance', 'Record operational expenses'),
  ('insurance:read', 'insurance', 'View insurers, patient policies, eligibility, and claims'),
  ('insurance:write', 'insurance', 'Manage insurer approvals, eligibility, GOP, and claims'),
  ('international:manage', 'insurance', 'Manage international patient enquiries and travel cases'),
  ('notifications:send', 'notifications', 'Send bilingual notifications and manage templates'),
  ('cms:manage', 'cms', 'Manage website specialties, services, articles, and FAQs'),
  ('admin:settings', 'admin', 'Edit verified clinic configuration settings and exports'),
  ('admin:users', 'admin', 'Manage staff accounts and RBAC assignments'),
  ('audit:read', 'audit', 'Inspect immutable audit logs'),
  ('patient_portal:self', 'patient', 'Access own patient portal records')
ON CONFLICT (code) DO NOTHING;

-- Role-Permission Matrix
WITH matrix(role_code, perm_code) AS (
  SELECT 'super_admin', code FROM public.permissions
  UNION ALL
  SELECT 'clinic_manager', unnest(ARRAY[
    'dashboard:view','appointments:read','appointments:write','patients:read','patients:write',
    'doctors:read','doctors:manage','billing:read','billing:write','billing:refund','billing:reconcile',
    'expenses:write','insurance:read','insurance:write','international:manage','notifications:send',
    'cms:manage','admin:settings','audit:read'
  ])
  UNION ALL
  SELECT 'receptionist', unnest(ARRAY[
    'dashboard:view','appointments:read','appointments:write','patients:read','patients:write',
    'doctors:read','billing:read','billing:write','notifications:send'
  ])
  UNION ALL
  SELECT 'doctor', unnest(ARRAY[
    'dashboard:view','appointments:read','patients:read','emr:read','emr:write',
    'prescriptions:write','lab:order','lab:results_write','attachments:read','attachments:write','doctors:read'
  ])
  UNION ALL
  SELECT 'accountant', unnest(ARRAY[
    'dashboard:view','patients:read','billing:read','billing:write','billing:refund',
    'billing:reconcile','expenses:write','insurance:read'
  ])
  UNION ALL
  SELECT 'insurance_coordinator', unnest(ARRAY[
    'dashboard:view','appointments:read','patients:read','patients:write','attachments:read',
    'attachments:write','billing:read','insurance:read','insurance:write','international:manage','notifications:send'
  ])
  UNION ALL
  SELECT 'patient', unnest(ARRAY['patient_portal:self'])
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM matrix m
JOIN public.roles r ON r.code = m.role_code
JOIN public.permissions p ON p.code = m.perm_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- System Settings (preserving confirmed vs pending_confirmation transparency)
INSERT INTO public.system_settings (key, value, verification_status, is_public, description)
VALUES
  ('clinic_name_en', 'Promed Clinics', 'confirmed', TRUE, 'Official English clinic name'),
  ('clinic_name_ar', 'عيادات بروميد التخصصية', 'confirmed', TRUE, 'Official Arabic clinic name'),
  ('phone_primary', '01025326395', 'confirmed', TRUE, 'Primary clinic contact phone'),
  ('phone_secondary', '01005802003', 'confirmed', TRUE, 'Secondary clinic contact phone'),
  ('whatsapp_number', '201025326395', 'confirmed', TRUE, 'WhatsApp Business coordination number'),
  ('clinic_email', 'info@promedclinics.com', 'confirmed', TRUE, 'Official clinic email address'),
  ('address_en', 'El-Nasr Street, Hurghada, Red Sea, Egypt', 'confirmed', TRUE, 'Street address confirmed; exact building landmark pending'),
  ('address_ar', 'شارع النصر، الغردقة، البحر الأحمر، مصر', 'confirmed', TRUE, 'Arabic street address confirmed'),
  ('working_hours_en', 'Saturday – Thursday: 10:00 AM – 10:00 PM (Egypt Time)', 'pending_confirmation', TRUE, 'Configured default schedule; confirm final daily clinic hours in Admin'),
  ('working_hours_ar', 'السبت – الخميس: 10:00 صباحاً – 10:00 مساءً (بتوقيت مصر)', 'pending_confirmation', TRUE, 'Arabic default hours pending final confirmation'),
  ('timezone', 'Africa/Cairo', 'confirmed', TRUE, 'Authoritative clinic schedule timezone'),
  ('slot_duration_minutes', '30', 'confirmed', FALSE, 'Default outpatient consultation slot length'),
  ('cancellation_notice_hours', '12', 'confirmed', TRUE, 'Minimum notice hours required for online cancel/reschedule'),
  ('default_currency', 'EGP', 'confirmed', TRUE, 'Primary accounting currency (minor unit: piastres)')
ON CONFLICT (key) DO NOTHING;

-- Booking Sources & Appointment Types
INSERT INTO public.booking_sources (code, label_en, label_ar)
VALUES
  ('online', 'Online Booking', 'حجز أونلاين'),
  ('reception', 'Front Desk Reception', 'الاستقبال'),
  ('phone', 'Telephone Desk', 'الهاتف'),
  ('whatsapp', 'WhatsApp Coordination', 'واتساب'),
  ('international_desk', 'International Patient Desk', 'مكتب المرضى الدوليين')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.appointment_types (code, name_en, name_ar, default_duration_minutes)
VALUES
  ('new_consultation', 'New Outpatient Consultation', 'كشف جديد', 30),
  ('follow_up', 'Follow-Up Visit', 'استشارة / متابعة', 20),
  ('lab_review', 'Laboratory & Diagnostic Review', 'مراجعة تحاليل وأشعة', 15),
  ('international_urgent', 'International Priority Visit', 'كشف عاجل للمرضى الدوليين', 30)
ON CONFLICT (code) DO NOTHING;

-- Clinic Weekly Schedule (Saturday=6 .. Thursday=4 open 10:00-22:00, Friday=5 closed by default)
INSERT INTO public.clinic_schedules (branch_id, day_of_week, open_time, close_time, is_closed)
SELECT b.id, d.day_of_week, '10:00'::TIME, '22:00'::TIME, (d.day_of_week = 5)
FROM public.branches b
CROSS JOIN (VALUES (0),(1),(2),(3),(4),(5),(6)) AS d(day_of_week)
WHERE b.code = 'HRG-MAIN'
ON CONFLICT (branch_id, day_of_week) DO NOTHING;

-- 6 Core Medical Specialties (100% authentic from Promed Clinics profile)
INSERT INTO public.specialties (
  slug, name_en, name_ar, short_desc_en, short_desc_ar, overview_en, overview_ar, icon_key, display_order
)
VALUES
  ('obstetrics-gynecology', 'Obstetrics & Gynecology', 'عيادة أمراض النساء والتوليد',
   'Antenatal care, women’s wellness, ultrasound monitoring, and gynecological consultations.',
   'متابعة الحمل، رعاية صحة المرأة، الفحص بالموجات فوق الصوتية، والاستشارات النسائية المتخصصة.',
   'Comprehensive outpatient obstetrics and gynecology services including routine prenatal checkups, gynecological evaluation, and preventive women’s health screening.',
   'تقدم عيادة النساء والتوليد رعاية متكاملة لصحة المرأة ومتابعة الحمل والفحوصات الوقائية في بيئة طبية آمنة تحترم الخصوصية.',
   'baby-care', 1),
  ('ent', 'ENT (Ear, Nose & Throat)', 'عيادة الأنف والأذن والحنجرة',
   'Diagnosis and outpatient management for ear, sinus, throat, and diving-related ear conditions.',
   'تشخيص وعلاج أمراض الأنف والأذن والحنجرة ومشاكل الجيوب الأنفية وآلام الأذن المرتبطة بالسباحة والغوص.',
   'Specialized ENT consultations for residents and Red Sea visitors experiencing sinusitis, ear infections, throat conditions, or barotrauma after water activities.',
   'تشخيص وعلاج أمراض الأذن والأنف والحنجرة والجيوب الأنفية، بما في ذلك فحص الأذن لرواد الأنشطة البحرية والغوص في الغردقة.',
   'ear', 2),
  ('internal-medicine', 'Internal Medicine', 'عيادة أمراض الباطنة',
   'Adult primary care, chronic disease management, hypertension, diabetes, and acute illness evaluation.',
   'تشخيص ومتابعة الأمراض الباطنية المزمنة مثل السكري وضغط الدم والحالات الحادة للبالغين.',
   'Evidence-based adult medical care addressing acute febrile illnesses, gastrointestinal symptoms, metabolic disorders, hypertension, and preventive checkups.',
   'رعاية طبية شاملة للبالغين تشمل متابعة الأمراض المزمنة كالسكري وارتفاع ضغط الدم وتقييم الحالات الباطنية الحادة.',
   'stethoscope', 3),
  ('pediatrics', 'Pediatrics', 'عيادة طب الأطفال',
   'Infant and child wellness visits, growth tracking, fever evaluation, and acute pediatric care.',
   'رعاية صحة الرضع والأطفال، متابعة النمو، وتشخيص وعلاج أمراض الأطفال الحادة.',
   'Family-centered pediatric consultations for residents and traveling families in Hurghada covering acute pediatric infections, respiratory checks, and developmental follow-up.',
   'عيادة متخصصة لرعاية الأطفال والرضع، تقييم حالات الحمى وأمراض الجهاز التنفسي، ومتابعة التغذية والنمو.',
   'heart-pulse', 4),
  ('nutrition-dietetics', 'Nutrition & Dietetics', 'عيادة التغذية العلاجية',
   'Clinical nutrition plans, metabolic support, weight management, and medical diet counseling.',
   'خطط التغذية العلاجية، إدارة الوزن، وتنظيم الوجبات المصاحبة للأمراض المزمنة.',
   'Personalized nutrition counseling coordinated with internal medicine and pediatrics for sustainable weight health, diabetes nutrition, and digestive comfort.',
   'برامج تغذية علاجية مخصصة بالتكامل مع عيادات الباطنة والأطفال لدعم الصحة العامة وإدارة الوزن والسكري.',
   'apple', 5),
  ('laboratory-services', 'Medical Laboratory Services', 'معمل التحاليل الطبية',
   'Same-day clinical blood chemistry, hematology, cultures, and preventive diagnostic panels.',
   'تحاليل الدم الكاملة، وظائف الكلى والكبد، والفحوصات المخبرية التشخيصية الدقيقة.',
   'Integrated outpatient laboratory testing supporting rapid turnaround for CBC, metabolic panels, urinalysis, travel health screening, and specialist diagnostic orders.',
   'خدمات تحاليل طبية شاملة لدعم التشخيص السريع لعيادات بروميد ومتابعة الفحوصات الدورية ونتائج المرضى.',
   'flask', 6)
ON CONFLICT (slug) DO NOTHING;

-- 6 Default Services
INSERT INTO public.services (specialty_id, code, name_en, name_ar, description_en, description_ar, default_price_piastres, currency, duration_minutes)
SELECT s.id, v.code, v.name_en, v.name_ar, v.desc_en, v.desc_ar, v.price, 'EGP', v.dur
FROM public.specialties s
JOIN (VALUES
  ('obstetrics-gynecology', 'OBG-CONS', 'OB/GYN Outpatient Consultation', 'كشف عيادة النساء والتوليد', 'Standard specialist consultation', 'كشف متخصص في أمراض النساء والتوليد', 0, 30),
  ('ent', 'ENT-CONS', 'ENT Outpatient Consultation', 'كشف عيادة الأنف والأذن والحنجرة', 'Ear, nose, and throat examination', 'فحص الأنف والأذن والحنجرة', 0, 30),
  ('internal-medicine', 'INT-CONS', 'Internal Medicine Consultation', 'كشف عيادة الباطنة', 'Adult internal medicine evaluation', 'فحص وتشخيص الأمراض الباطنية', 0, 30),
  ('pediatrics', 'PED-CONS', 'Pediatrics Outpatient Consultation', 'كشف عيادة طب الأطفال', 'Pediatric physical examination', 'كشف وفحص الأطفال والرضع', 0, 30),
  ('nutrition-dietetics', 'NUT-CONS', 'Clinical Nutrition Assessment', 'استشارة التغذية العلاجية', 'Body composition and dietary care plan', 'تقييم غذائي وخطة تغذية علاجية', 0, 30),
  ('laboratory-services', 'LAB-CBC', 'Complete Blood Count & Panel', 'صورة دم كاملة وفحوصات مخبرية', 'Diagnostic laboratory panel', 'فحص معملي شامل لصورة الدم', 0, 15)
) AS v(slug, code, name_en, name_ar, desc_en, desc_ar, price, dur)
  ON v.slug = s.slug
ON CONFLICT (code) DO NOTHING;

-- 6 Placeholder Unverified Clinic Duty Slots (Zero fabricated doctor names/credentials)
INSERT INTO public.doctors (
  branch_id, specialty_id, display_name_en, display_name_ar, bio_en, bio_ar,
  languages_spoken, consultation_fee_piastres, slot_duration_minutes,
  is_verified_profile, is_publicly_listed, is_active
)
SELECT
  b.id,
  s.id,
  v.name_en,
  v.name_ar,
  'Specialty clinic schedule active. Verified clinician credentials published upon clinic confirmation.',
  'العيادة التخصصية متاحة للحجز، ويتم اعتماد بيانات الطبيب فور تأكيدها من إدارة العيادة.',
  'Arabic, English',
  0,
  30,
  FALSE,
  TRUE,
  TRUE
FROM public.branches b
JOIN public.specialties s ON TRUE
JOIN (VALUES
  ('obstetrics-gynecology', 'OB/GYN Clinic — Duty Physician', 'عيادة أمراض النساء والتوليد — الطبيب المناوب'),
  ('ent', 'ENT Clinic — Duty Physician', 'عيادة الأنف والأذن والحنجرة — الطبيب المناوب'),
  ('internal-medicine', 'Internal Medicine Clinic — Duty Physician', 'عيادة أمراض الباطنة — الطبيب المناوب'),
  ('pediatrics', 'Pediatrics Clinic — Duty Physician', 'عيادة طب الأطفال — الطبيب المناوب'),
  ('nutrition-dietetics', 'Clinical Nutrition Clinic — Specialist', 'عيادة التغذية العلاجية — الأخصائي المناوب'),
  ('laboratory-services', 'Medical Laboratory — Diagnostic Desk', 'معمل التحاليل الطبية — الفحص المخبري')
) AS v(slug, name_en, name_ar) ON v.slug = s.slug
WHERE b.code = 'HRG-MAIN'
  AND NOT EXISTS (SELECT 1 FROM public.doctors d WHERE d.specialty_id = s.id);

INSERT INTO public.doctor_specialties (doctor_id, specialty_id, is_primary)
SELECT id, specialty_id, TRUE FROM public.doctors
ON CONFLICT (doctor_id, specialty_id) DO NOTHING;

-- Default Duty Shifts (Saturday-Thursday, 10:00-18:00 Egypt Time)
INSERT INTO public.doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, is_active)
SELECT d.id, dow.day_of_week, '10:00'::TIME, '18:00'::TIME, 30, TRUE
FROM public.doctors d
CROSS JOIN (VALUES (0),(1),(2),(3),(4),(6)) AS dow(day_of_week)
ON CONFLICT (doctor_id, day_of_week, start_time) DO NOTHING;

-- Financial Categories
INSERT INTO public.financial_categories (code, kind, name_en, name_ar)
VALUES
  ('REV-CONSULT', 'revenue', 'Outpatient Consultations', 'إيرادات الكشوفات والاستشارات'),
  ('REV-LAB', 'revenue', 'Laboratory Diagnostics', 'إيرادات التحاليل الطبية'),
  ('REV-PROC', 'revenue', 'Outpatient Procedures', 'إيرادات الإجراءات الطبية'),
  ('EXP-SUPPLIES', 'expense', 'Medical Supplies & Consumables', 'مستلزمات ومستهلكات طبية'),
  ('EXP-LAB', 'expense', 'Laboratory Reagents & Kits', 'مستلزمات ومحاليل المعمل'),
  ('EXP-UTILITIES', 'expense', 'Clinic Utilities & Maintenance', 'المرافق والصيانة الدورية'),
  ('EXP-STAFF', 'expense', 'Staffing & Operations', 'رواتب وتشغيل العيادة')
ON CONFLICT (code) DO NOTHING;

-- Bilingual Notification Templates
INSERT INTO public.notification_templates (code, channel, subject_en, subject_ar, body_en, body_ar, whatsapp_template_name)
VALUES
  ('BOOKING_CONFIRMED', 'whatsapp', 'Appointment Confirmed — Promed Clinics', 'تأكيد حجز الموعد — عيادات بروميد التخصصية',
   'Hello {{name}}, your appointment at Promed Clinics Hurghada ({{specialty}}) is confirmed for {{date}} at {{time}}. Ref: {{ref}}.',
   'مرحباً {{name}}، تم تأكيد موعدكم في عيادات بروميد التخصصية بالغردقة ({{specialty}}) يوم {{date}} الساعة {{time}}. رقم المرجع: {{ref}}.',
   'promed_booking_confirmed'),
  ('APPOINTMENT_REMINDER', 'whatsapp', 'Appointment Reminder — Promed Clinics', 'تذكير بالموعد — عيادات بروميد',
   'Reminder: Your visit at Promed Clinics Hurghada is scheduled for {{date}} at {{time}}. Ref: {{ref}}.',
   'تذكير: موعدكم القادم في عيادات بروميد بالغردقة يوم {{date}} الساعة {{time}}. رقم المرجع: {{ref}}.',
   'promed_appointment_reminder'),
  ('APPOINTMENT_CANCELLED', 'email', 'Appointment Cancelled — Promed Clinics', 'إلغاء الموعد — عيادات بروميد',
   'Hello {{name}}, your appointment (Ref: {{ref}}) has been cancelled as requested.',
   'مرحباً {{name}}، تم إلغاء موعدكم رقم {{ref}} بناءً على طلبكم.',
   NULL),
  ('LAB_RESULT_READY', 'email', 'Laboratory Report Available — Promed Clinics', 'نتيجة التحليل جاهزة — عيادات بروميد',
   'Hello {{name}}, your laboratory results from Promed Clinics are available in your secure Patient Portal.',
   'مرحباً {{name}}، نتائج تحاليلكم في عيادات بروميد التخصصية متاحة الآن عبر بوابة المريض الإلكترونية.',
   NULL),
  ('INTL_CASE_RECEIVED', 'email', 'International Patient Coordination — Promed Clinics', 'تأكيد استلام طلب التنسيق الطبي الدولي — عيادات بروميد',
   'Thank you {{name}}. Our Hurghada International Patient Coordinator has received enquiry {{ref}}.',
   'شكراً {{name}}. استلم منسق المرضى الدوليين طلبكم رقم {{ref}} وسيتواصل معكم قريباً.',
   NULL)
ON CONFLICT (code) DO NOTHING;

-- Health Articles & Bilingual FAQs
INSERT INTO public.articles (
  slug, specialty_id, title_en, title_ar, summary_en, summary_ar, content_en, content_ar, is_published, published_at
)
SELECT
  v.slug,
  s.id,
  v.title_en,
  v.title_ar,
  v.summary_en,
  v.summary_ar,
  v.content_en,
  v.content_ar,
  TRUE,
  NOW()
FROM (VALUES
  ('ear-care-swimming-diving-hurghada', 'ent',
   'Ear Care After Swimming & Red Sea Diving in Hurghada',
   'العناية بالأذن بعد السباحة والغوص في البحر الأحمر',
   'Practical ENT guidance for residents and travelers experiencing ear fullness or swimmer’s ear.',
   'إرشادات طبية للوقاية من التهاب الأذن الخارجية ومشاكل ضغط الأذن بعد الأنشطة البحرية.',
   'Enjoying Hurghada’s Red Sea waters can occasionally lead to trapped moisture, outer ear irritation, or mild pressure changes. Avoid inserting cotton swabs into the ear canal, gently dry the outer ear after swimming, and seek an ENT evaluation promptly if you experience persistent pain, muffled hearing, or discharge.',
   'الاستمتاع بالسباحة والغوص في الغردقة قد يصحبه أحياناً احتباس الرطوبة أو التهاب قناة الأذن الخارجية. يُنصح بتجفيف الأذن برفق وتجنب استخدام الأعواد القطنية داخل القناة السمعية، ومراجعة عيادة الأنف والأذن والحنجرة عند استمرار الألم أو ضعف السمع.',
   '2026-12-01T00:00:00Z'),
  ('routine-lab-checkups-adults', 'laboratory-services',
   'Understanding Essential Routine Laboratory Screenings',
   'أهمية التحاليل الدورية للكشف المبكر ومتابعة الصحة العامة',
   'How CBC, metabolic chemistry, and vitamin monitoring support timely medical decisions.',
   'دور تحاليل صورة الدم ووظائف الأعضاء في المتابعة الصحية الوقائية.',
   'Regular preventive lab testing enables physicians to detect anemia, blood sugar elevation, lipid changes, and kidney or liver strain before symptoms intensify. Promed Clinics coordinates physician-ordered testing and secure digital result review inside your Patient Portal.',
   'تساعد التحاليل الدورية في الاكتشاف المبكر لفقر الدم واضطرابات السكر ووظائف الكبد والكلى. يتم تنسيق طلبات المعمل ومراجعة النتائج بأمان من خلال السجل الطبي وبوابة المريض.',
   '2026-12-01T00:00:00Z'),
  ('travel-health-insurance-hurghada-guide', 'internal-medicine',
   'Preparing Documents for International Travel Medical Insurance',
   'تجهيز مستندات التأمين الطبي الدولي والسياحي عند زيارة العيادة',
   'What residents and tourists should bring for direct billing or reimbursement claims.',
   'المستندات المطلوبة لتسهيل إجراءات التأمين الطبي المباشر أو الاسترداد للمرضى الدوليين.',
   'To streamline insurance verification, please bring your physical or digital insurance card, passport or national ID, and insurer assistance contact details. Direct billing depends on verified insurer contract approval and valid Guarantee of Payment (GOP) authorization.',
   'لتسريع التحقق من التغطية التأمينية، يرجى إحضار بطاقة التأمين وجواز السفر أو البطاقة الشخصية وبيانات التواصل مع شركة التأمين. يخضع الدفع المباشر للتحقق المسبق وموافقة خطاب الضمان المالي.',
   '2026-12-01T00:00:00Z')
) AS v(slug, spec_slug, title_en, title_ar, summary_en, summary_ar, content_en, content_ar, pub_ts)
LEFT JOIN public.specialties s ON s.slug = v.spec_slug
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.faqs (category, question_en, question_ar, answer_en, answer_ar, display_order, is_published)
SELECT v.category, v.q_en, v.q_ar, v.a_en, v.a_ar, v.ord, TRUE
FROM (VALUES
  ('appointments', 'How do I book, reschedule, or cancel an appointment?', 'كيف يمكنني حجز موعد أو تعديله أو إلغاؤه؟',
   'You can book instantly online by selecting your specialty, clinic schedule, and available time slot, or manage your booking using your reference code and phone number up to 12 hours prior.',
   'يمكنك الحجز مباشرة أونلاين باختيار التخصص والطبيب والوقت المتاح، أو إدارة موعدك برقم المرجع ورقم الهاتف قبل الموعد بـ 12 ساعة على الأقل.', 1),
  ('insurance', 'Does Promed Clinics accept travel or international health insurance?', 'هل تقبل عيادات بروميد التأمين الطبي الدولي والسياحي؟',
   'We assist both insured and self-paying local and international patients. Direct cashless billing applies when an approved partner contract and Guarantee of Payment (GOP) are verified; otherwise we provide itemized English medical reports and receipts for reimbursement claims.',
   'ننسق استقبال المرضى المحليين والدوليين. يخضع الدفع المباشر لوجود تعاقد معتمد والتحقق من خطاب الضمان (GOP)، كما نصدر تقارير وفواتير تفصيلية معتمدة للاسترداد المالي.', 2),
  ('privacy', 'How are my medical records and lab attachments protected?', 'كيف يتم حماية سجلاتي الطبية ونتائج التحاليل؟',
   'All medical attachments and consultation notes are stored in private encrypted buckets, protected by strict Row Level Security, and accessible only to authorized treating clinicians or the authenticated patient.',
   'يتم حفظ كافة السجلات الطبية والمرفقات في مستودعات تخزين خاصة ومحمية بصلاحيات وصول صارمة بحيث لا يطلع عليها إلا الطبيب المختص أو المريض نفسه عبر حسابه.', 3),
  ('location', 'Where is Promed Clinics located in Hurghada?', 'أين تقع عيادات بروميد التخصصية في الغردقة؟',
   'Promed Clinics is located on El-Nasr Street, Hurghada, Red Sea Governorate, Egypt. Telephone: 010 25326395 / 010 05802003.',
   'تقع عيادات بروميد التخصصية في شارع النصر، الغردقة، البحر الأحمر، مصر. للتواصل: 01025326395 / 01005802003.', 4)
) AS v(category, q_en, q_ar, a_en, a_ar, ord)
WHERE NOT EXISTS (SELECT 1 FROM public.faqs f WHERE f.question_en = v.q_en);
