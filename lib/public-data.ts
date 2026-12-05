import { getDb } from './db/connection';
import type { PublicContactSummary } from '@/components/PublicHeader';

export interface PublicClinicBundle {
  contact: PublicContactSummary;
  whatsappNumber: string;
  workingHoursEn: string;
  workingHoursAr: string;
  settings: Record<
    string,
    { key: string; value: string; verification_status: string; label_en: string; label_ar: string }
  >;
  specialties: Array<{
    id: number;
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
    id: number;
    specialty_id: number;
    code: string;
    name_en: string;
    name_ar: string;
    service_type: string;
    default_price_piastres: number;
    currency: string;
    duration_minutes: number;
  }>;
  doctors: Array<{
    id: number;
    specialty_id: number;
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
    is_verified_profile: number;
    bio_en: string | null;
    bio_ar: string | null;
    specialty_name_en: string;
    specialty_name_ar: string;
    specialty_slug: string;
  }>;
  doctorSchedules: Array<{
    doctor_id: number;
    day_of_week: number;
    start_time: string;
    end_time: string;
    slot_duration_minutes: number;
  }>;
  approvedInsurers: Array<{
    id: number;
    name: string;
    tpa_administrator: string | null;
    billing_mode: string;
  }>;
  articles: Array<{
    id: number;
    slug: string;
    specialty_id: number | null;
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
    id: number;
    category: string;
    question_en: string;
    question_ar: string;
    answer_en: string;
    answer_ar: string;
  }>;
}

export function loadPublicClinicBundle(): PublicClinicBundle {
  const db = getDb();

  const settingsRows = db
    .prepare(
      `SELECT key, value, verification_status, label_en, label_ar
       FROM clinic_settings WHERE is_public = 1`
    )
    .all() as Array<{
    key: string;
    value: string;
    verification_status: string;
    label_en: string;
    label_ar: string;
  }>;

  const settings = Object.fromEntries(settingsRows.map((s) => [s.key, s]));

  const contact: PublicContactSummary = {
    phonePrimary: settings.phone_primary?.value || '010 25326395',
    phoneSecondary: settings.phone_secondary?.value || '010 05802003',
    email: settings.email_public?.value || 'info@promedclinics.com',
    addressEn: settings.address_en?.value || 'El-Nasr Street, Hurghada, Red Sea, Egypt',
    addressAr: settings.address_ar?.value || 'شارع النصر، الغردقة، البحر الأحمر، مصر',
  };

  const specialties = db
    .prepare(
      `SELECT id, slug, name_en, name_ar, short_desc_en, short_desc_ar, overview_en, overview_ar, icon_key, display_order
       FROM specialties WHERE is_active = 1 ORDER BY display_order ASC, id ASC`
    )
    .all() as PublicClinicBundle['specialties'];

  const services = db
    .prepare(
      `SELECT id, specialty_id, code, name_en, name_ar, service_type, default_price_piastres, currency, duration_minutes
       FROM services WHERE is_active = 1 ORDER BY specialty_id ASC, id ASC`
    )
    .all() as PublicClinicBundle['services'];

  const doctors = db
    .prepare(
      `SELECT d.id, d.specialty_id, d.slug, d.display_name_en, d.display_name_ar, d.title_en, d.title_ar,
              d.qualifications_en, d.qualifications_ar, d.languages_spoken, d.consultation_fee_piastres,
              d.slot_duration_minutes, d.is_verified_profile, d.bio_en, d.bio_ar,
              s.name_en as specialty_name_en, s.name_ar as specialty_name_ar, s.slug as specialty_slug
       FROM doctors d
       JOIN specialties s ON s.id = d.specialty_id
       WHERE d.is_active = 1 AND d.is_publicly_listed = 1
       ORDER BY s.display_order ASC, d.id ASC`
    )
    .all() as PublicClinicBundle['doctors'];

  const doctorSchedules = db
    .prepare(
      `SELECT doctor_id, day_of_week, start_time, end_time, slot_duration_minutes
       FROM doctor_schedules WHERE is_active = 1 ORDER BY day_of_week ASC, start_time ASC`
    )
    .all() as PublicClinicBundle['doctorSchedules'];

  const approvedInsurers = db
    .prepare(
      `SELECT id, name, tpa_administrator, billing_mode
       FROM insurance_providers
       WHERE approval_status = 'approved' AND publicly_listed = 1
       ORDER BY name ASC`
    )
    .all() as PublicClinicBundle['approvedInsurers'];

  const articles = db
    .prepare(
      `SELECT a.id, a.slug, a.specialty_id, a.title_en, a.title_ar, a.summary_en, a.summary_ar, a.content_en, a.content_ar, a.published_at,
              s.name_en as specialty_name_en, s.name_ar as specialty_name_ar
       FROM articles a
       LEFT JOIN specialties s ON s.id = a.specialty_id
       WHERE a.is_published = 1
       ORDER BY a.published_at DESC`
    )
    .all() as PublicClinicBundle['articles'];

  const faqs = db
    .prepare(
      `SELECT id, category, question_en, question_ar, answer_en, answer_ar
       FROM faqs WHERE is_published = 1 ORDER BY display_order ASC, id ASC`
    )
    .all() as PublicClinicBundle['faqs'];

  return JSON.parse(
    JSON.stringify({
      contact,
      whatsappNumber: settings.whatsapp_number?.value || '201025326395',
      workingHoursEn: settings.working_hours_en?.value || '',
      workingHoursAr: settings.working_hours_ar?.value || '',
      settings,
      specialties,
      services,
      doctors,
      doctorSchedules,
      approvedInsurers,
      articles,
      faqs,
    })
  ) as PublicClinicBundle;
}
