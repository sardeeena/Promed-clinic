import type { SupabaseClient } from '@supabase/supabase-js';
import type { PublicContactSummary } from '@/components/PublicHeader';
import { createSupabaseAnonClient } from './supabase/server';
import { ensureBaselineCatalogSeeded } from './supabase/bootstrap-catalog';
import { hasSupabasePublicConfig, hasSupabaseServerConfig, isSupabaseConfigError } from './supabase/config';

export interface PublicClinicBundle {
  configPending?: boolean;
  contact: PublicContactSummary;
  whatsappNumber: string;
  workingHoursEn: string;
  workingHoursAr: string;
  branchId: string;
  settings: Record<
    string,
    { key: string; value: string; verification_status: string; label_en: string; label_ar: string }
  >;
  specialties: Array<{
    id: string;
    slug: string;
    name_en: string;
    name_ar: string;
    short_desc_en: string;
    short_desc_ar: string;
    overview_en: string;
    overview_ar: string;
    icon_key: string;
    display_order: number;
  }>;
  services: Array<{
    id: string;
    specialty_id: string;
    code: string;
    name_en: string;
    name_ar: string;
    service_type: string;
    default_price_piastres: number;
    currency: string;
    duration_minutes: number;
  }>;
  doctors: Array<{
    id: string;
    specialty_id: string;
    slug: string;
    display_name_en: string;
    display_name_ar: string;
    title_en: string | null;
    title_ar: string | null;
    qualifications_en: string | null;
    qualifications_ar: string | null;
    languages_spoken: string;
    consultation_fee_piastres: number;
    slot_duration_minutes: number;
    is_verified_profile: boolean;
    bio_en: string | null;
    bio_ar: string | null;
    specialty_name_en: string;
    specialty_name_ar: string;
    specialty_slug: string;
  }>;
  doctorSchedules: Array<{
    doctor_id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    break_start: string | null;
    break_end: string | null;
    slot_duration_minutes: number;
  }>;
  approvedInsurers: Array<{
    id: string;
    name: string;
    tpa_administrator: string | null;
    billing_mode: string;
  }>;
  articles: Array<{
    id: string;
    slug: string;
    specialty_id: string | null;
    title_en: string;
    title_ar: string;
    summary_en: string;
    summary_ar: string;
    content_en: string;
    content_ar: string;
    published_at: string;
    specialty_name_en: string | null;
    specialty_name_ar: string | null;
  }>;
  faqs: Array<{
    id: string;
    category: string;
    question_en: string;
    question_ar: string;
    answer_en: string;
    answer_ar: string;
  }>;
}

export const BASELINE_SPECIALTIES: PublicClinicBundle['specialties'] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    slug: 'obstetrics-gynecology',
    name_en: 'Obstetrics & Gynecology',
    name_ar: 'عيادة أمراض النساء والتوليد',
    short_desc_en: 'Antenatal care, women’s wellness, ultrasound monitoring, and gynecological consultations.',
    short_desc_ar: 'متابعة الحمل، رعاية صحة المرأة، الفحص بالموجات فوق الصوتية، والاستشارات النسائية المتخصصة.',
    overview_en: 'Comprehensive outpatient obstetrics and gynecology services including routine prenatal checkups and preventive women’s health screening.',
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
    overview_en: 'Specialized ENT consultations for residents and Red Sea visitors experiencing sinusitis, ear infections, throat conditions, or barotrauma.',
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
    overview_en: 'Evidence-based adult medical care addressing acute febrile illnesses, metabolic disorders, hypertension, and preventive checkups.',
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
    overview_en: 'Family-centered pediatric consultations for residents and traveling families in Hurghada.',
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
    overview_en: 'Personalized nutrition counseling coordinated with internal medicine and pediatrics.',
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
    overview_en: 'Integrated outpatient laboratory testing supporting rapid turnaround for diagnostic orders.',
    overview_ar: 'خدمات تحاليل طبية شاملة لدعم التشخيص السريع لعيادات بروميد ومتابعة الفحوصات الدورية.',
    icon_key: 'flask',
    display_order: 6,
  },
];

// Baseline clinic duty slots matching supabase/seed.sql (zero fabricated practitioner names)
export const BASELINE_DOCTORS: PublicClinicBundle['doctors'] = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    specialty_id: '00000000-0000-4000-8000-000000000101',
    slug: '00000000-0000-4000-8000-000000000201',
    display_name_en: 'OB/GYN Clinic — Duty Physician',
    display_name_ar: 'عيادة أمراض النساء والتوليد — الطبيب المناوب',
    title_en: null,
    title_ar: null,
    qualifications_en: null,
    qualifications_ar: null,
    languages_spoken: 'Arabic, English',
    consultation_fee_piastres: 0,
    slot_duration_minutes: 30,
    is_verified_profile: false,
    bio_en: 'Specialty clinic schedule active. Verified clinician credentials published upon clinic confirmation.',
    bio_ar: 'العيادة التخصصية متاحة للحجز، ويتم اعتماد بيانات الطبيب فور تأكيدها من إدارة العيادة.',
    specialty_name_en: 'Obstetrics & Gynecology',
    specialty_name_ar: 'عيادة أمراض النساء والتوليد',
    specialty_slug: 'obstetrics-gynecology',
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    specialty_id: '00000000-0000-4000-8000-000000000102',
    slug: '00000000-0000-4000-8000-000000000202',
    display_name_en: 'ENT Clinic — Duty Physician',
    display_name_ar: 'عيادة الأنف والأذن والحنجرة — الطبيب المناوب',
    title_en: null,
    title_ar: null,
    qualifications_en: null,
    qualifications_ar: null,
    languages_spoken: 'Arabic, English',
    consultation_fee_piastres: 0,
    slot_duration_minutes: 30,
    is_verified_profile: false,
    bio_en: 'Specialty clinic schedule active. Verified clinician credentials published upon clinic confirmation.',
    bio_ar: 'العيادة التخصصية متاحة للحجز، ويتم اعتماد بيانات الطبيب فور تأكيدها من إدارة العيادة.',
    specialty_name_en: 'ENT (Ear, Nose & Throat)',
    specialty_name_ar: 'عيادة الأنف والأذن والحنجرة',
    specialty_slug: 'ent',
  },
  {
    id: '00000000-0000-4000-8000-000000000203',
    specialty_id: '00000000-0000-4000-8000-000000000103',
    slug: '00000000-0000-4000-8000-000000000203',
    display_name_en: 'Internal Medicine Clinic — Duty Physician',
    display_name_ar: 'عيادة أمراض الباطنة — الطبيب المناوب',
    title_en: null,
    title_ar: null,
    qualifications_en: null,
    qualifications_ar: null,
    languages_spoken: 'Arabic, English',
    consultation_fee_piastres: 0,
    slot_duration_minutes: 30,
    is_verified_profile: false,
    bio_en: 'Specialty clinic schedule active. Verified clinician credentials published upon clinic confirmation.',
    bio_ar: 'العيادة التخصصية متاحة للحجز، ويتم اعتماد بيانات الطبيب فور تأكيدها من إدارة العيادة.',
    specialty_name_en: 'Internal Medicine',
    specialty_name_ar: 'عيادة أمراض الباطنة',
    specialty_slug: 'internal-medicine',
  },
  {
    id: '00000000-0000-4000-8000-000000000204',
    specialty_id: '00000000-0000-4000-8000-000000000104',
    slug: '00000000-0000-4000-8000-000000000204',
    display_name_en: 'Pediatrics Clinic — Duty Physician',
    display_name_ar: 'عيادة طب الأطفال — الطبيب المناوب',
    title_en: null,
    title_ar: null,
    qualifications_en: null,
    qualifications_ar: null,
    languages_spoken: 'Arabic, English',
    consultation_fee_piastres: 0,
    slot_duration_minutes: 30,
    is_verified_profile: false,
    bio_en: 'Specialty clinic schedule active. Verified clinician credentials published upon clinic confirmation.',
    bio_ar: 'العيادة التخصصية متاحة للحجز، ويتم اعتماد بيانات الطبيب فور تأكيدها من إدارة العيادة.',
    specialty_name_en: 'Pediatrics',
    specialty_name_ar: 'عيادة طب الأطفال',
    specialty_slug: 'pediatrics',
  },
  {
    id: '00000000-0000-4000-8000-000000000205',
    specialty_id: '00000000-0000-4000-8000-000000000105',
    slug: '00000000-0000-4000-8000-000000000205',
    display_name_en: 'Clinical Nutrition Clinic — Specialist',
    display_name_ar: 'عيادة التغذية العلاجية — الأخصائي المناوب',
    title_en: null,
    title_ar: null,
    qualifications_en: null,
    qualifications_ar: null,
    languages_spoken: 'Arabic, English',
    consultation_fee_piastres: 0,
    slot_duration_minutes: 30,
    is_verified_profile: false,
    bio_en: 'Specialty clinic schedule active. Verified clinician credentials published upon clinic confirmation.',
    bio_ar: 'العيادة التخصصية متاحة للحجز، ويتم اعتماد بيانات الطبيب فور تأكيدها من إدارة العيادة.',
    specialty_name_en: 'Nutrition & Dietetics',
    specialty_name_ar: 'عيادة التغذية العلاجية',
    specialty_slug: 'nutrition-dietetics',
  },
  {
    id: '00000000-0000-4000-8000-000000000206',
    specialty_id: '00000000-0000-4000-8000-000000000106',
    slug: '00000000-0000-4000-8000-000000000206',
    display_name_en: 'Medical Laboratory — Diagnostic Desk',
    display_name_ar: 'معمل التحاليل الطبية — الفحص المخبري',
    title_en: null,
    title_ar: null,
    qualifications_en: null,
    qualifications_ar: null,
    languages_spoken: 'Arabic, English',
    consultation_fee_piastres: 0,
    slot_duration_minutes: 30,
    is_verified_profile: false,
    bio_en: 'Specialty clinic schedule active. Verified clinician credentials published upon clinic confirmation.',
    bio_ar: 'العيادة التخصصية متاحة للحجز، ويتم اعتماد بيانات الطبيب فور تأكيدها من إدارة العيادة.',
    specialty_name_en: 'Medical Laboratory Services',
    specialty_name_ar: 'معمل التحاليل الطبية',
    specialty_slug: 'laboratory-services',
  },
];

// Saturday-Thursday 10:00-18:00 Egypt Time (matches supabase/seed.sql)
export const BASELINE_DOCTOR_SCHEDULES: PublicClinicBundle['doctorSchedules'] = BASELINE_DOCTORS.flatMap((doc) =>
  [0, 1, 2, 3, 4, 6].map((dayOfWeek) => ({
    doctor_id: doc.id,
    day_of_week: dayOfWeek,
    start_time: '10:00',
    end_time: '18:00',
    break_start: null,
    break_end: null,
    slot_duration_minutes: 30,
  }))
);

function buildUnconfiguredBaselineBundle(): PublicClinicBundle {
  return {
    configPending: true,
    contact: {
      phonePrimary: '010 25326395',
      phoneSecondary: '010 05802003',
      email: 'info@promedclinics.com',
      addressEn: 'El-Nasr Street, Hurghada, Red Sea, Egypt',
      addressAr: 'شارع النصر، الغردقة، البحر الأحمر، مصر',
    },
    whatsappNumber: '201025326395',
    workingHoursEn: 'Saturday – Thursday: 10:00 AM – 10:00 PM (Egypt Time)',
    workingHoursAr: 'السبت – الخميس: 10:00 صباحاً – 10:00 مساءً (بتوقيت مصر)',
    branchId: '',
    settings: {
      phone_primary: {
        key: 'phone_primary',
        value: '01025326395',
        verification_status: 'confirmed',
        label_en: 'Primary Phone',
        label_ar: 'الهاتف الرئيسي',
      },
      working_hours_en: {
        key: 'working_hours_en',
        value: 'Saturday – Thursday: 10:00 AM – 10:00 PM (Egypt Time)',
        verification_status: 'pending_confirmation',
        label_en: 'Working Hours (EN)',
        label_ar: 'مواعيد العمل',
      },
    },
    specialties: BASELINE_SPECIALTIES,
    services: [],
    doctors: BASELINE_DOCTORS,
    doctorSchedules: BASELINE_DOCTOR_SCHEDULES,
    approvedInsurers: [],
    articles: [],
    faqs: [],
  };
}

export async function loadDefaultBranchId(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase
    .from('branches')
    .select('id')
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .single();
  if (error || !data) {
    throw new Error('No active clinic branch found in database.');
  }
  return data.id;
}

export async function loadPublicClinicBundle(): Promise<PublicClinicBundle> {
  if (!hasSupabasePublicConfig()) {
    return buildUnconfiguredBaselineBundle();
  }

  let supabase: SupabaseClient;
  try {
    supabase = createSupabaseAnonClient();
  } catch (err) {
    if (isSupabaseConfigError(err)) {
      return buildUnconfiguredBaselineBundle();
    }
    throw err;
  }

  const fetchBundleRows = () =>
    Promise.all([
      supabase
        .from('system_settings')
        .select('key, value, verification_status, description')
        .eq('is_public', true),
      supabase
        .from('branches')
        .select('id')
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('specialties')
        .select('id, slug, name_en, name_ar, short_desc_en, short_desc_ar, overview_en, overview_ar, icon_key, display_order')
        .eq('is_active', true)
        .order('display_order', { ascending: true }),
      supabase
        .from('services')
        .select('id, specialty_id, code, name_en, name_ar, default_price_piastres, currency, duration_minutes')
        .eq('is_active', true)
        .order('code', { ascending: true }),
      supabase
        .from('doctors')
        .select(
          'id, specialty_id, display_name_en, display_name_ar, title_en, title_ar, qualifications_en, qualifications_ar, languages_spoken, consultation_fee_piastres, slot_duration_minutes, is_verified_profile, bio_en, bio_ar'
        )
        .eq('is_active', true)
        .eq('is_publicly_listed', true),
      supabase
        .from('doctor_schedules')
        .select('doctor_id, day_of_week, start_time, end_time, break_start, break_end, slot_duration_minutes')
        .eq('is_active', true)
        .order('day_of_week', { ascending: true })
        .order('start_time', { ascending: true }),
      supabase
        .from('insurance_providers')
        .select('id, name, tpa_administrator, billing_mode')
        .eq('approval_status', 'approved')
        .eq('publicly_listed', true)
        .order('name', { ascending: true }),
      supabase
        .from('articles')
        .select('id, slug, specialty_id, title_en, title_ar, summary_en, summary_ar, content_en, content_ar, published_at, specialties(name_en, name_ar)')
        .eq('is_published', true)
        .order('published_at', { ascending: false }),
      supabase
        .from('faqs')
        .select('id, category, question_en, question_ar, answer_en, answer_ar')
        .eq('is_published', true)
        .order('display_order', { ascending: true }),
    ]);

  let [
    { data: settingsRows, error: settingsErr },
    { data: branchRow },
    { data: specialties },
    { data: services },
    { data: doctorRows },
    { data: doctorSchedules },
    { data: approvedInsurers },
    { data: articleRows },
    { data: faqs },
  ] = await fetchBundleRows();

  if (settingsErr) {
    return buildUnconfiguredBaselineBundle();
  }

  if (
    hasSupabaseServerConfig() &&
    (!branchRow || !specialties?.length || !doctorRows?.length || !doctorSchedules?.length)
  ) {
    const seeded = await ensureBaselineCatalogSeeded({ forceCheck: true });
    if (seeded) {
      [
        { data: settingsRows, error: settingsErr },
        { data: branchRow },
        { data: specialties },
        { data: services },
        { data: doctorRows },
        { data: doctorSchedules },
        { data: approvedInsurers },
        { data: articleRows },
        { data: faqs },
      ] = await fetchBundleRows();

      if (settingsErr) {
        return buildUnconfiguredBaselineBundle();
      }
    }
  }

  const settings: PublicClinicBundle['settings'] = {};
  for (const row of settingsRows ?? []) {
    settings[row.key] = {
      key: row.key,
      value: row.value,
      verification_status: row.verification_status,
      label_en: row.description || row.key,
      label_ar: row.description || row.key,
    };
  }

  const contact: PublicContactSummary = {
    phonePrimary: settings.phone_primary?.value || '010 25326395',
    phoneSecondary: settings.phone_secondary?.value || '010 05802003',
    email: settings.clinic_email?.value || settings.email_public?.value || 'info@promedclinics.com',
    addressEn: settings.address_en?.value || 'El-Nasr Street, Hurghada, Red Sea, Egypt',
    addressAr: settings.address_ar?.value || 'شارع النصر، الغردقة، البحر الأحمر، مصر',
  };

  const specById = new Map((specialties ?? []).map((s) => [s.id, s]));

  const doctors = (doctorRows ?? [])
    .flatMap((d) => {
      const spec = specById.get(d.specialty_id);
      if (!spec) return [];
      return [
        {
          id: d.id,
          specialty_id: d.specialty_id,
          slug: d.id,
          display_name_en: d.display_name_en,
          display_name_ar: d.display_name_ar,
          title_en: d.title_en,
          title_ar: d.title_ar,
          qualifications_en: d.qualifications_en,
          qualifications_ar: d.qualifications_ar,
          languages_spoken: d.languages_spoken,
          consultation_fee_piastres: d.consultation_fee_piastres,
          slot_duration_minutes: d.slot_duration_minutes,
          is_verified_profile: Boolean(d.is_verified_profile),
          bio_en: d.bio_en,
          bio_ar: d.bio_ar,
          specialty_name_en: spec.name_en,
          specialty_name_ar: spec.name_ar,
          specialty_slug: spec.slug,
          _order: spec.display_order,
        },
      ];
    })
    .sort((a, b) => a._order - b._order)
    .map(({ _order, ...rest }) => rest);

  const articles = (articleRows ?? []).map((a) => {
    const spec = a.specialties as unknown as { name_en: string; name_ar: string } | null;
    return {
      id: a.id,
      slug: a.slug,
      specialty_id: a.specialty_id,
      title_en: a.title_en,
      title_ar: a.title_ar,
      summary_en: a.summary_en,
      summary_ar: a.summary_ar,
      content_en: a.content_en,
      content_ar: a.content_ar,
      published_at: a.published_at || new Date().toISOString(),
      specialty_name_en: spec?.name_en ?? null,
      specialty_name_ar: spec?.name_ar ?? null,
    };
  });

  const mappedServices = (services ?? []).map((sv) => ({
    ...sv,
    service_type: sv.code.startsWith('LAB-') ? 'lab_test' : 'consultation',
  }));

  const hasLiveSpecialties = Boolean(specialties && specialties.length > 0);
  const resolvedSpecialties = hasLiveSpecialties ? specialties! : BASELINE_SPECIALTIES;
  const resolvedDoctors =
    doctors.length > 0 || (branchRow && hasLiveSpecialties) ? doctors : BASELINE_DOCTORS;
  const resolvedSchedules =
    (doctorSchedules && doctorSchedules.length > 0) || (branchRow && doctors.length > 0)
      ? (doctorSchedules ?? []).map((s) => ({
          ...s,
          start_time: String(s.start_time).slice(0, 5),
          end_time: String(s.end_time).slice(0, 5),
          break_start: s.break_start ? String(s.break_start).slice(0, 5) : null,
          break_end: s.break_end ? String(s.break_end).slice(0, 5) : null,
        }))
      : BASELINE_DOCTOR_SCHEDULES;

  return {
    contact,
    whatsappNumber: settings.whatsapp_number?.value || '201025326395',
    workingHoursEn: settings.working_hours_en?.value || '',
    workingHoursAr: settings.working_hours_ar?.value || '',
    branchId: branchRow?.id || '',
    settings,
    specialties: resolvedSpecialties,
    services: mappedServices,
    doctors: resolvedDoctors,
    doctorSchedules: resolvedSchedules,
    approvedInsurers: approvedInsurers ?? [],
    articles,
    faqs: faqs ?? [],
  };
}
