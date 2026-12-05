import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/connection';

export async function GET() {
  const db = getDb();

  const settingsRows = db
    .prepare(
      `SELECT key, value, category, label_en, label_ar, verification_status
       FROM clinic_settings WHERE is_public = 1`
    )
    .all() as Array<{
    key: string;
    value: string;
    category: string;
    label_en: string;
    label_ar: string;
    verification_status: string;
  }>;

  const settings = Object.fromEntries(settingsRows.map((s) => [s.key, s]));

  const specialties = db
    .prepare(
      `SELECT id, slug, name_en, name_ar, short_desc_en, short_desc_ar, overview_en, overview_ar, icon_key, display_order
       FROM specialties WHERE is_active = 1 ORDER BY display_order ASC, id ASC`
    )
    .all();

  const services = db
    .prepare(
      `SELECT id, specialty_id, code, name_en, name_ar, description_en, description_ar, service_type, default_price_piastres, currency, duration_minutes
       FROM services WHERE is_active = 1 ORDER BY specialty_id ASC, id ASC`
    )
    .all();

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
    .all();

  const doctorSchedules = db
    .prepare(
      `SELECT doctor_id, day_of_week, start_time, end_time, slot_duration_minutes
       FROM doctor_schedules WHERE is_active = 1 ORDER BY day_of_week ASC, start_time ASC`
    )
    .all();

  // Only list insurers that have verified signed approval AND are marked publicly_listed
  const approvedInsurers = db
    .prepare(
      `SELECT id, name, tpa_administrator, billing_mode
       FROM insurance_providers
       WHERE approval_status = 'approved' AND publicly_listed = 1
       ORDER BY name ASC`
    )
    .all();

  const articles = db
    .prepare(
      `SELECT a.id, a.slug, a.specialty_id, a.title_en, a.title_ar, a.summary_en, a.summary_ar, a.content_en, a.content_ar, a.published_at,
              s.name_en as specialty_name_en, s.name_ar as specialty_name_ar
       FROM articles a
       LEFT JOIN specialties s ON s.id = a.specialty_id
       WHERE a.is_published = 1
       ORDER BY a.published_at DESC`
    )
    .all();

  const faqs = db
    .prepare(
      `SELECT id, category, question_en, question_ar, answer_en, answer_ar
       FROM faqs WHERE is_published = 1 ORDER BY display_order ASC, id ASC`
    )
    .all();

  return NextResponse.json({
    settings,
    specialties,
    services,
    doctors,
    doctorSchedules,
    approvedInsurers,
    articles,
    faqs,
  });
}
