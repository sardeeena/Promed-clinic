import { getSupabaseAdminClient } from './admin';
import { hasSupabaseServerConfig } from './config';

export const BASELINE_ORGANIZATION = {
  code: 'PROMED',
  name_en: 'Promed Clinics',
  name_ar: 'عيادات بروميد التخصصية',
  default_currency: 'EGP',
  default_timezone: 'Africa/Cairo',
} as const;

export const BASELINE_BRANCH = {
  code: 'HRG-MAIN',
  name_en: 'Promed Clinics — Hurghada (El-Nasr Street)',
  name_ar: 'عيادات بروميد التخصصية — الغردقة (شارع النصر)',
  address_en: 'El-Nasr Street, Hurghada, Red Sea, Egypt',
  address_ar: 'شارع النصر، الغردقة، البحر الأحمر، مصر',
  phone_primary: '01025326395',
  phone_secondary: '01005802003',
  whatsapp_number: '201025326395',
  email: 'info@promedclinics.com',
  timezone: 'Africa/Cairo',
} as const;

export const BASELINE_ROLES = [
  {
    code: 'super_admin',
    name_en: 'Super Administrator',
    name_ar: 'مدير النظام الأعلى',
    description: 'Full clinic governance, security, RBAC & audit access',
    is_staff_role: true,
  },
  {
    code: 'clinic_manager',
    name_en: 'Clinic Manager',
    name_ar: 'مدير العيادة',
    description: 'Operations, scheduling, financial reporting, CMS & staff supervision',
    is_staff_role: true,
  },
  {
    code: 'receptionist',
    name_en: 'Receptionist / Front Desk',
    name_ar: 'الاستقبال وحجز المواعيد',
    description: 'Scheduling, patient check-in, registration, and front-desk receipts without EMR access',
    is_staff_role: true,
  },
  {
    code: 'doctor',
    name_en: 'Medical Doctor',
    name_ar: 'طبيب',
    description: 'Assigned patient EMR, diagnoses, prescriptions, and lab orders',
    is_staff_role: true,
  },
  {
    code: 'accountant',
    name_en: 'Accountant / Cashier',
    name_ar: 'المحاسب والخزينة',
    description: 'Invoices, payments, refunds, expenses, cash closing without clinical notes access',
    is_staff_role: true,
  },
  {
    code: 'insurance_coordinator',
    name_en: 'Insurance & International Coordinator',
    name_ar: 'منسق التأمين والمرضى الدوليين',
    description: 'Insurance eligibility, GOP, claims, and international desk coordination',
    is_staff_role: true,
  },
  {
    code: 'patient',
    name_en: 'Patient Portal User',
    name_ar: 'مريض',
    description: 'Self-service access strictly to own appointments, prescriptions, labs & documents',
    is_staff_role: false,
  },
] as const;

export const BASELINE_PERMISSIONS = [
  { code: 'dashboard:view', module: 'dashboard', description: 'View clinic operational KPI dashboard' },
  { code: 'appointments:read', module: 'appointments', description: 'View appointments and waiting list' },
  { code: 'appointments:write', module: 'appointments', description: 'Create, reschedule, cancel, and check in appointments' },
  { code: 'patients:read', module: 'patients', description: 'Search and view patient demographics' },
  { code: 'patients:write', module: 'patients', description: 'Create and update patient files' },
  { code: 'emr:read', module: 'emr', description: 'View clinical encounters, diagnoses, and medical histories' },
  { code: 'emr:write', module: 'emr', description: 'Create clinical encounters and immutable clinical amendments' },
  { code: 'prescriptions:write', module: 'emr', description: 'Issue and print medical prescriptions' },
  { code: 'lab:order', module: 'emr', description: 'Create laboratory test orders' },
  { code: 'lab:results_write', module: 'emr', description: 'Record and upload laboratory results' },
  { code: 'attachments:read', module: 'attachments', description: 'Download private medical or identity attachments' },
  { code: 'attachments:write', module: 'attachments', description: 'Upload private medical or identity attachments' },
  { code: 'doctors:read', module: 'doctors', description: 'View doctor profiles and schedules' },
  { code: 'doctors:manage', module: 'doctors', description: 'Create/verify doctors, shifts, and leaves' },
  { code: 'billing:read', module: 'finance', description: 'View invoices and payment receipts' },
  { code: 'billing:write', module: 'finance', description: 'Issue invoices and record payments' },
  { code: 'billing:refund', module: 'finance', description: 'Approve discounts and process refunds' },
  { code: 'billing:reconcile', module: 'finance', description: 'Perform daily cash closing and revenue reconciliation' },
  { code: 'expenses:write', module: 'finance', description: 'Record operational expenses' },
  { code: 'insurance:read', module: 'insurance', description: 'View insurers, patient policies, eligibility, and claims' },
  { code: 'insurance:write', module: 'insurance', description: 'Manage insurer approvals, eligibility, GOP, and claims' },
  { code: 'international:manage', module: 'insurance', description: 'Manage international patient enquiries and travel cases' },
  { code: 'notifications:send', module: 'notifications', description: 'Send bilingual notifications and manage templates' },
  { code: 'cms:manage', module: 'cms', description: 'Manage website specialties, services, articles, and FAQs' },
  { code: 'admin:settings', module: 'admin', description: 'Edit verified clinic configuration settings and exports' },
  { code: 'admin:users', module: 'admin', description: 'Manage staff accounts and RBAC assignments' },
  { code: 'audit:read', module: 'audit', description: 'Inspect immutable audit logs' },
  { code: 'patient_portal:self', module: 'patient', description: 'Access own patient portal records' },
] as const;

export const BASELINE_ROLE_PERMISSION_MAP: Record<string, string[]> = {
  super_admin: BASELINE_PERMISSIONS.map((p) => p.code),
  clinic_manager: [
    'dashboard:view',
    'appointments:read',
    'appointments:write',
    'patients:read',
    'patients:write',
    'doctors:read',
    'doctors:manage',
    'billing:read',
    'billing:write',
    'billing:refund',
    'billing:reconcile',
    'expenses:write',
    'insurance:read',
    'insurance:write',
    'international:manage',
    'notifications:send',
    'cms:manage',
    'admin:settings',
    'audit:read',
  ],
  receptionist: [
    'dashboard:view',
    'appointments:read',
    'appointments:write',
    'patients:read',
    'patients:write',
    'doctors:read',
    'billing:read',
    'billing:write',
    'notifications:send',
  ],
  doctor: [
    'dashboard:view',
    'appointments:read',
    'patients:read',
    'emr:read',
    'emr:write',
    'prescriptions:write',
    'lab:order',
    'lab:results_write',
    'attachments:read',
    'attachments:write',
    'doctors:read',
  ],
  accountant: [
    'dashboard:view',
    'patients:read',
    'billing:read',
    'billing:write',
    'billing:refund',
    'billing:reconcile',
    'expenses:write',
    'insurance:read',
  ],
  insurance_coordinator: [
    'dashboard:view',
    'appointments:read',
    'patients:read',
    'patients:write',
    'attachments:read',
    'attachments:write',
    'billing:read',
    'insurance:read',
    'insurance:write',
    'international:manage',
    'notifications:send',
  ],
  patient: ['patient_portal:self'],
};

export const BASELINE_SETTINGS = [
  { key: 'clinic_name_en', value: 'Promed Clinics', verification_status: 'confirmed', is_public: true, description: 'Official English clinic name' },
  { key: 'clinic_name_ar', value: 'عيادات بروميد التخصصية', verification_status: 'confirmed', is_public: true, description: 'Official Arabic clinic name' },
  { key: 'phone_primary', value: '01025326395', verification_status: 'confirmed', is_public: true, description: 'Primary clinic contact phone' },
  { key: 'phone_secondary', value: '01005802003', verification_status: 'confirmed', is_public: true, description: 'Secondary clinic contact phone' },
  { key: 'whatsapp_number', value: '201025326395', verification_status: 'confirmed', is_public: true, description: 'WhatsApp Business coordination number' },
  { key: 'clinic_email', value: 'info@promedclinics.com', verification_status: 'confirmed', is_public: true, description: 'Official clinic email address' },
  { key: 'address_en', value: 'El-Nasr Street, Hurghada, Red Sea, Egypt', verification_status: 'confirmed', is_public: true, description: 'Street address confirmed; exact building landmark pending' },
  { key: 'address_ar', value: 'شارع النصر، الغردقة، البحر الأحمر، مصر', verification_status: 'confirmed', is_public: true, description: 'Arabic street address confirmed' },
  { key: 'working_hours_en', value: 'Saturday – Thursday: 10:00 AM – 10:00 PM (Egypt Time)', verification_status: 'pending_confirmation', is_public: true, description: 'Configured default schedule; confirm final daily clinic hours in Admin' },
  { key: 'working_hours_ar', value: 'السبت – الخميس: 10:00 صباحاً – 10:00 مساءً (بتوقيت مصر)', verification_status: 'pending_confirmation', is_public: true, description: 'Arabic default hours pending final confirmation' },
  { key: 'timezone', value: 'Africa/Cairo', verification_status: 'confirmed', is_public: true, description: 'Authoritative clinic schedule timezone' },
  { key: 'slot_duration_minutes', value: '30', verification_status: 'confirmed', is_public: false, description: 'Default outpatient consultation slot length' },
  { key: 'cancellation_notice_hours', value: '12', verification_status: 'confirmed', is_public: true, description: 'Minimum notice hours required for online cancel/reschedule' },
  { key: 'default_currency', value: 'EGP', verification_status: 'confirmed', is_public: true, description: 'Primary accounting currency (minor unit: piastres)' },
] as const;

export const BASELINE_BOOKING_SOURCES = [
  { code: 'online', label_en: 'Online Booking', label_ar: 'حجز أونلاين' },
  { code: 'reception', label_en: 'Front Desk Reception', label_ar: 'الاستقبال' },
  { code: 'phone', label_en: 'Telephone Desk', label_ar: 'الهاتف' },
  { code: 'whatsapp', label_en: 'WhatsApp Coordination', label_ar: 'واتساب' },
  { code: 'international_desk', label_en: 'International Patient Desk', label_ar: 'مكتب المرضى الدوليين' },
] as const;

export const BASELINE_APPOINTMENT_TYPES = [
  { code: 'new_consultation', name_en: 'New Outpatient Consultation', name_ar: 'كشف جديد', default_duration_minutes: 30 },
  { code: 'follow_up', name_en: 'Follow-Up Visit', name_ar: 'استشارة / متابعة', default_duration_minutes: 20 },
  { code: 'lab_review', name_en: 'Laboratory & Diagnostic Review', name_ar: 'مراجعة تحاليل وأشعة', default_duration_minutes: 15 },
  { code: 'international_urgent', name_en: 'International Priority Visit', name_ar: 'كشف عاجل للمرضى الدوليين', default_duration_minutes: 30 },
] as const;

export const BASELINE_CATALOG_SPECIALTIES = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    slug: 'obstetrics-gynecology',
    name_en: 'Obstetrics & Gynecology',
    name_ar: 'عيادة أمراض النساء والتوليد',
    short_desc_en: 'Antenatal care, women’s wellness, ultrasound monitoring, and gynecological consultations.',
    short_desc_ar: 'متابعة الحمل، رعاية صحة المرأة، الفحص بالموجات فوق الصوتية، والاستشارات النسائية المتخصصة.',
    overview_en: 'Comprehensive outpatient obstetrics and gynecology services including routine prenatal checkups, gynecological evaluation, and preventive women’s health screening.',
    overview_ar: 'تقدم عيادة النساء والتوليد رعاية متكاملة لصحة المرأة ومتابعة الحمل والفحوصات الوقائية في بيئة طبية آمنة تحترم الخصوصية.',
    icon_key: 'baby-care',
    display_order: 1,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    slug: 'ent',
    name_en: 'ENT (Ear, Nose & Throat)',
    name_ar: 'عيادة الأنف والأذن والحنجرة',
    short_desc_en: 'Diagnosis and outpatient management for ear, sinus, throat, and diving-related ear conditions.',
    short_desc_ar: 'تشخيص وعلاج أمراض الأنف والأذن والحنجرة ومشاكل الجيوب الأنفية وآلام الأذن المرتبطة بالسباحة والغوص.',
    overview_en: 'Specialized ENT consultations for residents and Red Sea visitors experiencing sinusitis, ear infections, throat conditions, or barotrauma after water activities.',
    overview_ar: 'تشخيص وعلاج أمراض الأذن والأنف والحنجرة والجيوب الأنفية، بما في ذلك فحص الأذن لرواد الأنشطة البحرية والغوص في الغردقة.',
    icon_key: 'ear',
    display_order: 2,
  },
  {
    id: '00000000-0000-4000-8000-000000000103',
    slug: 'internal-medicine',
    name_en: 'Internal Medicine',
    name_ar: 'عيادة أمراض الباطنة',
    short_desc_en: 'Adult primary care, chronic disease management, hypertension, diabetes, and acute illness evaluation.',
    short_desc_ar: 'تشخيص ومتابعة الأمراض الباطنية المزمنة مثل السكري وضغط الدم والحالات الحادة للبالغين.',
    overview_en: 'Evidence-based adult medical care addressing acute febrile illnesses, gastrointestinal symptoms, metabolic disorders, hypertension, and preventive checkups.',
    overview_ar: 'رعاية طبية شاملة للبالغين تشمل متابعة الأمراض المزمنة كالسكري وارتفاع ضغط الدم وتقييم الحالات الباطنية الحادة.',
    icon_key: 'stethoscope',
    display_order: 3,
  },
  {
    id: '00000000-0000-4000-8000-000000000104',
    slug: 'pediatrics',
    name_en: 'Pediatrics',
    name_ar: 'عيادة طب الأطفال',
    short_desc_en: 'Infant and child wellness visits, growth tracking, fever evaluation, and acute pediatric care.',
    short_desc_ar: 'رعاية صحة الرضع والأطفال، متابعة النمو، وتشخيص وعلاج أمراض الأطفال الحادة.',
    overview_en: 'Family-centered pediatric consultations for residents and traveling families in Hurghada covering acute pediatric infections, respiratory checks, and developmental follow-up.',
    overview_ar: 'عيادة متخصصة لرعاية الأطفال والرضع، تقييم حالات الحمى وأمراض الجهاز التنفسي، ومتابعة التغذية والنمو.',
    icon_key: 'heart-pulse',
    display_order: 4,
  },
  {
    id: '00000000-0000-4000-8000-000000000105',
    slug: 'nutrition-dietetics',
    name_en: 'Nutrition & Dietetics',
    name_ar: 'عيادة التغذية العلاجية',
    short_desc_en: 'Clinical nutrition plans, metabolic support, weight management, and medical diet counseling.',
    short_desc_ar: 'خطط التغذية العلاجية، إدارة الوزن، وتنظيم الوجبات المصاحبة للأمراض المزمنة.',
    overview_en: 'Personalized nutrition counseling coordinated with internal medicine and pediatrics for sustainable weight health, diabetes nutrition, and digestive comfort.',
    overview_ar: 'برامج تغذية علاجية مخصصة بالتكامل مع عيادات الباطنة والأطفال لدعم الصحة العامة وإدارة الوزن والسكري.',
    icon_key: 'apple',
    display_order: 5,
  },
  {
    id: '00000000-0000-4000-8000-000000000106',
    slug: 'laboratory-services',
    name_en: 'Medical Laboratory Services',
    name_ar: 'معمل التحاليل الطبية',
    short_desc_en: 'Same-day clinical blood chemistry, hematology, cultures, and preventive diagnostic panels.',
    short_desc_ar: 'تحاليل الدم الكاملة، وظائف الكلى والكبد، والفحوصات المخبرية التشخيصية الدقيقة.',
    overview_en: 'Integrated outpatient laboratory testing supporting rapid turnaround for CBC, metabolic panels, urinalysis, travel health screening, and specialist diagnostic orders.',
    overview_ar: 'خدمات تحاليل طبية شاملة لدعم التشخيص السريع لعيادات بروميد ومتابعة الفحوصات الدورية ونتائج المرضى.',
    icon_key: 'flask',
    display_order: 6,
  },
] as const;

export const BASELINE_SERVICES = [
  { slug: 'obstetrics-gynecology', code: 'OBG-CONS', name_en: 'OB/GYN Outpatient Consultation', name_ar: 'كشف عيادة النساء والتوليد', description_en: 'Standard specialist consultation', description_ar: 'كشف متخصص في أمراض النساء والتوليد', default_price_piastres: 0, currency: 'EGP', duration_minutes: 30 },
  { slug: 'ent', code: 'ENT-CONS', name_en: 'ENT Outpatient Consultation', name_ar: 'كشف عيادة الأنف والأذن والحنجرة', description_en: 'Ear, nose, and throat examination', description_ar: 'فحص الأنف والأذن والحنجرة', default_price_piastres: 0, currency: 'EGP', duration_minutes: 30 },
  { slug: 'internal-medicine', code: 'INT-CONS', name_en: 'Internal Medicine Consultation', name_ar: 'كشف عيادة الباطنة', description_en: 'Adult internal medicine evaluation', description_ar: 'فحص وتشخيص الأمراض الباطنية', default_price_piastres: 0, currency: 'EGP', duration_minutes: 30 },
  { slug: 'pediatrics', code: 'PED-CONS', name_en: 'Pediatrics Outpatient Consultation', name_ar: 'كشف عيادة طب الأطفال', description_en: 'Pediatric physical examination', description_ar: 'كشف وفحص الأطفال والرضع', default_price_piastres: 0, currency: 'EGP', duration_minutes: 30 },
  { slug: 'nutrition-dietetics', code: 'NUT-CONS', name_en: 'Clinical Nutrition Assessment', name_ar: 'استشارة التغذية العلاجية', description_en: 'Body composition and dietary care plan', description_ar: 'تقييم غذائي وخطة تغذية علاجية', default_price_piastres: 0, currency: 'EGP', duration_minutes: 30 },
  { slug: 'laboratory-services', code: 'LAB-CBC', name_en: 'Complete Blood Count & Panel', name_ar: 'صورة دم كاملة وفحوصات مخبرية', description_en: 'Diagnostic laboratory panel', description_ar: 'فحص معملي شامل لصورة الدم', default_price_piastres: 0, currency: 'EGP', duration_minutes: 15 },
] as const;

export const BASELINE_DUTY_SLOTS = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    specialty_slug: 'obstetrics-gynecology',
    display_name_en: 'OB/GYN Clinic — Duty Physician',
    display_name_ar: 'عيادة أمراض النساء والتوليد — الطبيب المناوب',
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    specialty_slug: 'ent',
    display_name_en: 'ENT Clinic — Duty Physician',
    display_name_ar: 'عيادة الأنف والأذن والحنجرة — الطبيب المناوب',
  },
  {
    id: '00000000-0000-4000-8000-000000000203',
    specialty_slug: 'internal-medicine',
    display_name_en: 'Internal Medicine Clinic — Duty Physician',
    display_name_ar: 'عيادة أمراض الباطنة — الطبيب المناوب',
  },
  {
    id: '00000000-0000-4000-8000-000000000204',
    specialty_slug: 'pediatrics',
    display_name_en: 'Pediatrics Clinic — Duty Physician',
    display_name_ar: 'عيادة طب الأطفال — الطبيب المناوب',
  },
  {
    id: '00000000-0000-4000-8000-000000000205',
    specialty_slug: 'nutrition-dietetics',
    display_name_en: 'Clinical Nutrition Clinic — Specialist',
    display_name_ar: 'عيادة التغذية العلاجية — الأخصائي المناوب',
  },
  {
    id: '00000000-0000-4000-8000-000000000206',
    specialty_slug: 'laboratory-services',
    display_name_en: 'Medical Laboratory — Diagnostic Desk',
    display_name_ar: 'معمل التحاليل الطبية — الفحص المخبري',
  },
] as const;

export const BASELINE_FINANCIAL_CATEGORIES = [
  { code: 'REV-CONSULT', kind: 'revenue', name_en: 'Outpatient Consultations', name_ar: 'إيرادات الكشوفات والاستشارات' },
  { code: 'REV-LAB', kind: 'revenue', name_en: 'Laboratory Diagnostics', name_ar: 'إيرادات التحاليل الطبية' },
  { code: 'REV-PROC', kind: 'revenue', name_en: 'Outpatient Procedures', name_ar: 'إيرادات الإجراءات الطبية' },
  { code: 'EXP-SUPPLIES', kind: 'expense', name_en: 'Medical Supplies & Consumables', name_ar: 'مستلزمات ومستهلكات طبية' },
  { code: 'EXP-LAB', kind: 'expense', name_en: 'Laboratory Reagents & Kits', name_ar: 'مستلزمات ومحاليل المعمل' },
  { code: 'EXP-UTILITIES', kind: 'expense', name_en: 'Clinic Utilities & Maintenance', name_ar: 'المرافق والصيانة الدورية' },
  { code: 'EXP-STAFF', kind: 'expense', name_en: 'Staffing & Operations', name_ar: 'رواتب وتشغيل العيادة' },
] as const;

export const BASELINE_NOTIFICATION_TEMPLATES = [
  {
    code: 'BOOKING_CONFIRMED',
    channel: 'whatsapp',
    subject_en: 'Appointment Confirmed — Promed Clinics',
    subject_ar: 'تأكيد حجز الموعد — عيادات بروميد التخصصية',
    body_en: 'Hello {{name}}, your appointment at Promed Clinics Hurghada ({{specialty}}) is confirmed for {{date}} at {{time}}. Ref: {{ref}}.',
    body_ar: 'مرحباً {{name}}، تم تأكيد موعدكم في عيادات بروميد التخصصية بالغردقة ({{specialty}}) يوم {{date}} الساعة {{time}}. رقم المرجع: {{ref}}.',
    whatsapp_template_name: 'promed_booking_confirmed',
  },
  {
    code: 'APPOINTMENT_REMINDER',
    channel: 'whatsapp',
    subject_en: 'Appointment Reminder — Promed Clinics',
    subject_ar: 'تذكير بالموعد — عيادات بروميد',
    body_en: 'Reminder: Your visit at Promed Clinics Hurghada is scheduled for {{date}} at {{time}}. Ref: {{ref}}.',
    body_ar: 'تذكير: موعدكم القادم في عيادات بروميد بالغردقة يوم {{date}} الساعة {{time}}. رقم المرجع: {{ref}}.',
    whatsapp_template_name: 'promed_appointment_reminder',
  },
  {
    code: 'APPOINTMENT_CANCELLED',
    channel: 'email',
    subject_en: 'Appointment Cancelled — Promed Clinics',
    subject_ar: 'إلغاء الموعد — عيادات بروميد',
    body_en: 'Hello {{name}}, your appointment (Ref: {{ref}}) has been cancelled as requested.',
    body_ar: 'مرحباً {{name}}، تم إلغاء موعدكم رقم {{ref}} بناءً على طلبكم.',
    whatsapp_template_name: null,
  },
  {
    code: 'LAB_RESULT_READY',
    channel: 'email',
    subject_en: 'Laboratory Report Available — Promed Clinics',
    subject_ar: 'نتيجة التحليل جاهزة — عيادات بروميد',
    body_en: 'Hello {{name}}, your laboratory results from Promed Clinics are available in your secure Patient Portal.',
    body_ar: 'مرحباً {{name}}، نتائج تحاليلكم في عيادات بروميد التخصصية متاحة الآن عبر بوابة المريض الإلكترونية.',
    whatsapp_template_name: null,
  },
  {
    code: 'INTL_CASE_RECEIVED',
    channel: 'email',
    subject_en: 'International Patient Coordination — Promed Clinics',
    subject_ar: 'تأكيد استلام طلب التنسيق الطبي الدولي — عيادات بروميد',
    body_en: 'Thank you {{name}}. Our Hurghada International Patient Coordinator has received enquiry {{ref}}.',
    body_ar: 'شكراً {{name}}. استلم منسق المرضى الدوليين طلبكم رقم {{ref}} وسيتواصل معكم قريباً.',
    whatsapp_template_name: null,
  },
] as const;

export const BASELINE_ARTICLES = [
  {
    slug: 'ear-care-swimming-diving-hurghada',
    spec_slug: 'ent',
    title_en: 'Ear Care After Swimming & Red Sea Diving in Hurghada',
    title_ar: 'العناية بالأذن بعد السباحة والغوص في البحر الأحمر',
    summary_en: 'Practical ENT guidance for residents and travelers experiencing ear fullness or swimmer’s ear.',
    summary_ar: 'إرشادات طبية للوقاية من التهاب الأذن الخارجية ومشاكل ضغط الأذن بعد الأنشطة البحرية.',
    content_en: 'Enjoying Hurghada’s Red Sea waters can occasionally lead to trapped moisture, outer ear irritation, or mild pressure changes. Avoid inserting cotton swabs into the ear canal, gently dry the outer ear after swimming, and seek an ENT evaluation promptly if you experience persistent pain, muffled hearing, or discharge.',
    content_ar: 'الاستمتاع بالسباحة والغوص في الغردقة قد يصحبه أحياناً احتباس الرطوبة أو التهاب قناة الأذن الخارجية. يُنصح بتجفيف الأذن برفق وتجنب استخدام الأعواد القطنية داخل القناة السمعية، ومراجعة عيادة الأنف والأذن والحنجرة عند استمرار الألم أو ضعف السمع.',
    is_published: true,
    published_at: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'routine-lab-checkups-adults',
    spec_slug: 'laboratory-services',
    title_en: 'Understanding Essential Routine Laboratory Screenings',
    title_ar: 'أهمية التحاليل الدورية للكشف المبكر ومتابعة الصحة العامة',
    summary_en: 'How CBC, metabolic chemistry, and vitamin monitoring support timely medical decisions.',
    summary_ar: 'دور تحاليل صورة الدم ووظائف الأعضاء في المتابعة الصحية الوقائية.',
    content_en: 'Regular preventive lab testing enables physicians to detect anemia, blood sugar elevation, lipid changes, and kidney or liver strain before symptoms intensify. Promed Clinics coordinates physician-ordered testing and secure digital result review inside your Patient Portal.',
    content_ar: 'تساعد التحاليل الدورية في الاكتشاف المبكر لفقر الدم واضطرابات السكر ووظائف الكبد والكلى. يتم تنسيق طلبات المعمل ومراجعة النتائج بأمان من خلال السجل الطبي وبوابة المريض.',
    is_published: true,
    published_at: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'travel-health-insurance-hurghada-guide',
    spec_slug: 'internal-medicine',
    title_en: 'Preparing Documents for International Travel Medical Insurance',
    title_ar: 'تجهيز مستندات التأمين الطبي الدولي والسياحي عند زيارة العيادة',
    summary_en: 'What residents and tourists should bring for direct billing or reimbursement claims.',
    summary_ar: 'المستندات المطلوبة لتسهيل إجراءات التأمين الطبي المباشر أو الاسترداد للمرضى الدوليين.',
    content_en: 'To streamline insurance verification, please bring your physical or digital insurance card, passport or national ID, and insurer assistance contact details. Direct billing depends on verified insurer contract approval and valid Guarantee of Payment (GOP) authorization.',
    content_ar: 'لتسريع التحقق من التغطية التأمينية، يرجى إحضار بطاقة التأمين وجواز السفر أو البطاقة الشخصية وبيانات التواصل مع شركة التأمين. يخضع الدفع المباشر للتحقق المسبق وموافقة خطاب الضمان المالي.',
    is_published: true,
    published_at: '2026-12-01T00:00:00Z',
  },
] as const;

export const BASELINE_FAQS = [
  {
    category: 'appointments',
    question_en: 'How do I book, reschedule, or cancel an appointment?',
    question_ar: 'كيف يمكنني حجز موعد أو تعديله أو إلغاؤه؟',
    answer_en: 'You can book instantly online by selecting your specialty, clinic schedule, and available time slot, or manage your booking using your reference code and phone number up to 12 hours prior.',
    answer_ar: 'يمكنك الحجز مباشرة أونلاين باختيار التخصص والطبيب والوقت المتاح، أو إدارة موعدك برقم المرجع ورقم الهاتف قبل الموعد بـ 12 ساعة على الأقل.',
    display_order: 1,
    is_published: true,
  },
  {
    category: 'insurance',
    question_en: 'Does Promed Clinics accept travel or international health insurance?',
    question_ar: 'هل تقبل عيادات بروميد التأمين الطبي الدولي والسياحي؟',
    answer_en: 'We assist both insured and self-paying local and international patients. Direct cashless billing applies when an approved partner contract and Guarantee of Payment (GOP) are verified; otherwise we provide itemized English medical reports and receipts for reimbursement claims.',
    answer_ar: 'ننسق استقبال المرضى المحليين والدوليين. يخضع الدفع المباشر لوجود تعاقد معتمد والتحقق من خطاب الضمان (GOP)، كما نصدر تقارير وفواتير تفصيلية معتمدة للاسترداد المالي.',
    display_order: 2,
    is_published: true,
  },
  {
    category: 'privacy',
    question_en: 'How are my medical records and lab attachments protected?',
    question_ar: 'كيف يتم حماية سجلاتي الطبية ونتائج التحاليل؟',
    answer_en: 'All medical attachments and consultation notes are stored in private encrypted buckets, protected by strict Row Level Security, and accessible only to authorized treating clinicians or the authenticated patient.',
    answer_ar: 'يتم حفظ كافة السجلات الطبية والمرفقات في مستودعات تخزين خاصة ومحمية بصلاحيات وصول صارمة بحيث لا يطلع عليها إلا الطبيب المختص أو المريض نفسه عبر حسابه.',
    display_order: 3,
    is_published: true,
  },
  {
    category: 'location',
    question_en: 'Where is Promed Clinics located in Hurghada?',
    question_ar: 'أين تقع عيادات بروميد التخصصية في الغردقة؟',
    answer_en: 'Promed Clinics is located on El-Nasr Street, Hurghada, Red Sea Governorate, Egypt. Telephone: 010 25326395 / 010 05802003.',
    answer_ar: 'تقع عيادات بروميد التخصصية في شارع النصر، الغردقة، البحر الأحمر، مصر. للتواصل: 01025326395 / 01005802003.',
    display_order: 4,
    is_published: true,
  },
] as const;

let catalogVerified = false;
let inFlightSeedPromise: Promise<boolean> | null = null;

async function requireSeedWrite<T extends { error: { message: string } | null }>(
  label: string,
  operation: PromiseLike<T>
): Promise<T> {
  const result = await operation;
  if (result.error) {
    throw new Error(`Baseline catalog seed failed at ${label}: ${result.error.message}`);
  }
  return result;
}

async function runIdempotentSeed(): Promise<boolean> {
  if (!hasSupabaseServerConfig()) {
    return false;
  }

  const admin = getSupabaseAdminClient();

  const countResults = await Promise.all([
    admin.from('branches').select('id', { count: 'exact', head: true }).eq('is_active', true),
    admin.from('specialties').select('id', { count: 'exact', head: true }).eq('is_active', true),
    admin.from('doctors').select('id', { count: 'exact', head: true }).eq('is_active', true),
    admin.from('services').select('id', { count: 'exact', head: true }).eq('is_active', true),
    admin.from('clinic_schedules').select('id', { count: 'exact', head: true }),
    admin.from('roles').select('id', { count: 'exact', head: true }),
    admin.from('permissions').select('id', { count: 'exact', head: true }),
    admin.from('role_permissions').select('role_id', { count: 'exact', head: true }),
    admin.from('system_settings').select('key', { count: 'exact', head: true }),
    admin.from('doctor_specialties').select('doctor_id', { count: 'exact', head: true }),
    admin.from('financial_categories').select('id', { count: 'exact', head: true }),
    admin.from('notification_templates').select('id', { count: 'exact', head: true }),
    admin.from('articles').select('id', { count: 'exact', head: true }),
    admin.from('faqs').select('id', { count: 'exact', head: true }),
    admin.from('booking_sources').select('code', { count: 'exact', head: true }),
    admin.from('appointment_types').select('id', { count: 'exact', head: true }),
  ]);
  if (countResults.some((result) => result.error)) {
    console.error('Baseline catalog verification could not read all required tables.');
    return false;
  }
  const [
    { count: branchCount },
    { count: specialtyCount },
    { count: doctorCount },
    { count: serviceCount },
    { count: clinicScheduleCount },
    { count: roleCount },
    { count: permissionCount },
    { count: rolePermissionCount },
    { count: systemSettingCount },
    { count: doctorSpecialtyCount },
    { count: financialCategoryCount },
    { count: notificationTemplateCount },
    { count: articleCount },
    { count: faqCatalogCount },
    { count: bookingSourceCount },
    { count: apptTypeCount },
  ] = countResults;

  if (
    (branchCount ?? 0) > 0 &&
    (specialtyCount ?? 0) > 0 &&
    (doctorCount ?? 0) > 0 &&
    (serviceCount ?? 0) > 0 &&
    (clinicScheduleCount ?? 0) > 0 &&
    (roleCount ?? 0) >= 7 &&
    (permissionCount ?? 0) > 0 &&
    (rolePermissionCount ?? 0) > 0 &&
    (systemSettingCount ?? 0) > 0 &&
    (doctorSpecialtyCount ?? 0) > 0 &&
    (financialCategoryCount ?? 0) > 0 &&
    (notificationTemplateCount ?? 0) > 0 &&
    (articleCount ?? 0) > 0 &&
    (faqCatalogCount ?? 0) > 0 &&
    (bookingSourceCount ?? 0) > 0 &&
    (apptTypeCount ?? 0) > 0
  ) {
    catalogVerified = true;
    return true;
  }

  // 1. Organization
  await requireSeedWrite(
    'organizations',
    admin.from('organizations').upsert(BASELINE_ORGANIZATION, { onConflict: 'code', ignoreDuplicates: true })
  );
  const { data: orgRow, error: orgErr } = await admin
    .from('organizations')
    .select('id')
    .eq('code', BASELINE_ORGANIZATION.code)
    .limit(1)
    .maybeSingle();
  if (orgErr || !orgRow) {
    console.error('Baseline catalog seed failed at organizations:', orgErr?.message);
    return false;
  }

  // 2. Branch
  await requireSeedWrite(
    'branches',
    admin.from('branches').upsert(
      { ...BASELINE_BRANCH, organization_id: orgRow.id },
      { onConflict: 'code', ignoreDuplicates: true }
    )
  );
  const { data: branchRow, error: branchErr } = await admin
    .from('branches')
    .select('id')
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (branchErr || !branchRow) {
    console.error('Baseline catalog seed failed at branches:', branchErr?.message);
    return false;
  }

  // 3. Roles & Permissions
  await requireSeedWrite(
    'roles',
    admin.from('roles').upsert([...BASELINE_ROLES], { onConflict: 'code', ignoreDuplicates: true })
  );
  await requireSeedWrite(
    'permissions',
    admin.from('permissions').upsert([...BASELINE_PERMISSIONS], { onConflict: 'code', ignoreDuplicates: true })
  );

  const [{ data: roleRows, error: roleRowsError }, { data: permRows, error: permRowsError }] =
    await Promise.all([
      admin.from('roles').select('id, code'),
      admin.from('permissions').select('id, code'),
    ]);
  if (roleRowsError || permRowsError || !roleRows || !permRows) {
    throw new Error('Baseline catalog seed could not load role and permission mappings.');
  }

  if (roleRows && permRows) {
    const roleByCode = new Map(roleRows.map((r) => [r.code, r.id]));
    const permByCode = new Map(permRows.map((p) => [p.code, p.id]));
    const rolePermPairs: Array<{ role_id: string; permission_id: string }> = [];
    for (const [roleCode, permCodes] of Object.entries(BASELINE_ROLE_PERMISSION_MAP)) {
      const roleId = roleByCode.get(roleCode);
      if (!roleId) continue;
      for (const permCode of permCodes) {
        const permId = permByCode.get(permCode);
        if (permId) {
          rolePermPairs.push({ role_id: roleId, permission_id: permId });
        }
      }
    }
    if (rolePermPairs.length > 0) {
      await requireSeedWrite(
        'role_permissions',
        admin.from('role_permissions').upsert(rolePermPairs, {
          onConflict: 'role_id,permission_id',
          ignoreDuplicates: true,
        })
      );
    }
  }

  // 4. Settings, Booking Sources, Appointment Types, Clinic Schedules
  await Promise.all([
    requireSeedWrite(
      'system_settings',
      admin.from('system_settings').upsert([...BASELINE_SETTINGS], { onConflict: 'key', ignoreDuplicates: true })
    ),
    requireSeedWrite(
      'booking_sources',
      admin.from('booking_sources').upsert([...BASELINE_BOOKING_SOURCES], { onConflict: 'code', ignoreDuplicates: true })
    ),
    requireSeedWrite(
      'appointment_types',
      admin.from('appointment_types').upsert([...BASELINE_APPOINTMENT_TYPES], { onConflict: 'code', ignoreDuplicates: true })
    ),
    requireSeedWrite(
      'clinic_schedules',
      admin.from('clinic_schedules').upsert(
        [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          branch_id: branchRow.id,
          day_of_week: dayOfWeek,
          open_time: '10:00',
          close_time: '22:00',
          is_closed: dayOfWeek === 5,
        })),
        { onConflict: 'branch_id,day_of_week', ignoreDuplicates: true }
      )
    ),
  ]);

  // 5. Specialties
  await requireSeedWrite(
    'specialties',
    admin.from('specialties').upsert([...BASELINE_CATALOG_SPECIALTIES], { onConflict: 'slug', ignoreDuplicates: true })
  );
  const { data: specRows, error: specErr } = await admin
    .from('specialties')
    .select('id, slug')
    .eq('is_active', true);
  if (specErr || !specRows || specRows.length === 0) {
    console.error('Baseline catalog seed failed at specialties:', specErr?.message);
    return false;
  }
  const specIdBySlug = new Map(specRows.map((s) => [s.slug, s.id]));

  // 6. Services
  const servicePayloads = BASELINE_SERVICES.flatMap((sv) => {
    const specId = specIdBySlug.get(sv.slug);
    if (!specId) return [];
    return [
      {
        specialty_id: specId,
        code: sv.code,
        name_en: sv.name_en,
        name_ar: sv.name_ar,
        description_en: sv.description_en,
        description_ar: sv.description_ar,
        default_price_piastres: sv.default_price_piastres,
        currency: sv.currency,
        duration_minutes: sv.duration_minutes,
      },
    ];
  });
  if (servicePayloads.length > 0) {
    await requireSeedWrite(
      'services',
      admin.from('services').upsert(servicePayloads, { onConflict: 'code', ignoreDuplicates: true })
    );
  }

  // 7. Unverified Clinic Duty Slots (one per specialty where none exists yet)
  const { data: existingDoctors, error: existingDoctorsError } = await admin
    .from('doctors')
    .select('id, specialty_id');
  if (existingDoctorsError || !existingDoctors) {
    throw new Error('Baseline catalog seed could not inspect existing doctors.');
  }
  const specialtiesWithDoctor = new Set(existingDoctors.map((d) => d.specialty_id));

  const missingDutyDoctors = BASELINE_DUTY_SLOTS.flatMap((slot) => {
    const specId = specIdBySlug.get(slot.specialty_slug);
    if (!specId || specialtiesWithDoctor.has(specId)) return [];
    return [
      {
        id: slot.id,
        branch_id: branchRow.id,
        specialty_id: specId,
        display_name_en: slot.display_name_en,
        display_name_ar: slot.display_name_ar,
        bio_en: 'Specialty clinic schedule active. Verified clinician credentials published upon clinic confirmation.',
        bio_ar: 'العيادة التخصصية متاحة للحجز، ويتم اعتماد بيانات الطبيب فور تأكيدها من إدارة العيادة.',
        languages_spoken: 'Arabic, English',
        consultation_fee_piastres: 0,
        slot_duration_minutes: 30,
        is_verified_profile: false,
        is_publicly_listed: true,
        is_active: true,
      },
    ];
  });

  if (missingDutyDoctors.length > 0) {
    await requireSeedWrite(
      'placeholder doctors',
      admin.from('doctors').upsert(missingDutyDoctors, { onConflict: 'id', ignoreDuplicates: true })
    );
  }

  // 8. Doctor Specialty links. Doctor schedules must be explicitly configured by clinic staff.
  const { data: allDoctors, error: allDoctorsError } = await admin
    .from('doctors')
    .select('id, specialty_id')
    .eq('is_active', true);
  if (allDoctorsError || !allDoctors) {
    throw new Error('Baseline catalog seed could not load active doctors.');
  }

  if (allDoctors.length > 0) {
    await requireSeedWrite(
      'doctor_specialties',
      admin.from('doctor_specialties').upsert(
        allDoctors.map((d) => ({
          doctor_id: d.id,
          specialty_id: d.specialty_id,
          is_primary: true,
        })),
        { onConflict: 'doctor_id,specialty_id', ignoreDuplicates: true }
      )
    );
  }

  // 9. Financial Categories, Notification Templates, CMS Articles & FAQs
  await Promise.all([
    requireSeedWrite(
      'financial_categories',
      admin.from('financial_categories').upsert([...BASELINE_FINANCIAL_CATEGORIES], { onConflict: 'code', ignoreDuplicates: true })
    ),
    requireSeedWrite(
      'notification_templates',
      admin.from('notification_templates').upsert([...BASELINE_NOTIFICATION_TEMPLATES], { onConflict: 'code', ignoreDuplicates: true })
    ),
    requireSeedWrite(
      'articles',
      admin.from('articles').upsert(
        BASELINE_ARTICLES.map((a) => ({
          slug: a.slug,
          specialty_id: specIdBySlug.get(a.spec_slug) ?? null,
          title_en: a.title_en,
          title_ar: a.title_ar,
          summary_en: a.summary_en,
          summary_ar: a.summary_ar,
          content_en: a.content_en,
          content_ar: a.content_ar,
          is_published: a.is_published,
          published_at: a.published_at,
        })),
        { onConflict: 'slug', ignoreDuplicates: true }
      )
    ),
  ]);

  const { count: faqCount, error: faqCountError } = await admin
    .from('faqs')
    .select('id', { count: 'exact', head: true });
  if (faqCountError) {
    throw new Error(`Baseline catalog seed could not verify FAQs: ${faqCountError.message}`);
  }
  if ((faqCount ?? 0) === 0) {
    await requireSeedWrite('faqs', admin.from('faqs').insert([...BASELINE_FAQS]));
  }

  const finalChecks = await Promise.all([
    admin.from('branches').select('id', { count: 'exact', head: true }).eq('is_active', true),
    admin.from('specialties').select('id', { count: 'exact', head: true }).eq('is_active', true),
    admin.from('doctors').select('id', { count: 'exact', head: true }).eq('is_active', true),
    admin.from('services').select('id', { count: 'exact', head: true }).eq('is_active', true),
    admin.from('clinic_schedules').select('id', { count: 'exact', head: true }),
    admin.from('roles').select('id', { count: 'exact', head: true }),
    admin.from('permissions').select('id', { count: 'exact', head: true }),
    admin.from('role_permissions').select('role_id', { count: 'exact', head: true }),
    admin.from('system_settings').select('key', { count: 'exact', head: true }),
    admin.from('doctor_specialties').select('doctor_id', { count: 'exact', head: true }),
    admin.from('financial_categories').select('id', { count: 'exact', head: true }),
    admin.from('notification_templates').select('id', { count: 'exact', head: true }),
    admin.from('articles').select('id', { count: 'exact', head: true }),
    admin.from('faqs').select('id', { count: 'exact', head: true }),
    admin.from('booking_sources').select('code', { count: 'exact', head: true }),
    admin.from('appointment_types').select('id', { count: 'exact', head: true }),
  ]);
  if (
    finalChecks.some((result) => result.error) ||
    (finalChecks[0].count ?? 0) === 0 ||
    (finalChecks[1].count ?? 0) === 0 ||
    (finalChecks[2].count ?? 0) === 0 ||
    (finalChecks[3].count ?? 0) === 0 ||
    (finalChecks[4].count ?? 0) === 0 ||
    (finalChecks[5].count ?? 0) < 7 ||
    (finalChecks[6].count ?? 0) === 0 ||
    (finalChecks[7].count ?? 0) === 0 ||
    (finalChecks[8].count ?? 0) === 0 ||
    (finalChecks[9].count ?? 0) === 0 ||
    (finalChecks[10].count ?? 0) === 0 ||
    (finalChecks[11].count ?? 0) === 0 ||
    (finalChecks[12].count ?? 0) === 0 ||
    (finalChecks[13].count ?? 0) === 0 ||
    (finalChecks[14].count ?? 0) === 0 ||
    (finalChecks[15].count ?? 0) === 0
  ) {
    throw new Error('Baseline catalog seeding finished with an incomplete catalog; refusing to mark it verified.');
  }

  catalogVerified = true;
  return true;
}

/**
 * Ensures clean, idempotent baseline clinic catalog rows from `supabase/seed.sql`
 * exist when connected to a freshly migrated Supabase database.
 */
export async function ensureBaselineCatalogSeeded(options?: { forceCheck?: boolean }): Promise<boolean> {
  if (!hasSupabaseServerConfig()) {
    return false;
  }
  if (catalogVerified && !options?.forceCheck) {
    return true;
  }
  if (!inFlightSeedPromise) {
    inFlightSeedPromise = runIdempotentSeed()
      .catch((error: unknown) => {
        catalogVerified = false;
        console.error(
          'Baseline catalog seeding failed safely:',
          error instanceof Error ? error.message : 'Unknown database error'
        );
        return false;
      })
      .finally(() => {
        inFlightSeedPromise = null;
      });
  }
  return inFlightSeedPromise;
}
