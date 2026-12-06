'use client';

import Link from 'next/link';
import { Calendar, Clock } from 'lucide-react';
import { useI18n } from '@/components/AppProviders';
import { PublicShell } from '@/components/PublicShell';
import { SpecialtyIcon } from '@/components/SpecialtyIcon';
import {
  ClinicBackLink,
  DirectionalArrow,
  DoctorCard,
  INTERACTIVE_CARD_CLASS,
  SpecialtyCard,
  STATIC_INFO_CARD_CLASS,
} from '@/components/InteractiveCard';
import { formatCurrency } from '@/lib/domain/finance';
import type { PublicClinicBundle } from '@/lib/public-data';

export function SpecialtiesView({
  data,
  slug,
}: {
  data: PublicClinicBundle;
  slug?: string;
}) {
  const { locale, t } = useI18n();

  if (slug) {
    const spec = data.specialties.find((s) => s.slug === slug);
    if (!spec) {
      return (
        <PublicShell
          contact={data.contact}
          whatsappNumber={data.whatsappNumber}
          specialties={data.specialties}
        >
          <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
            <h1 className="text-2xl font-bold">{locale === 'ar' ? 'التخصص غير موجود' : 'Specialty not found'}</h1>
            <Link href="/specialties" className="text-[#441A8D] font-bold underline">
              {t.common.back}
            </Link>
          </div>
        </PublicShell>
      );
    }

    const specServices = data.services.filter((sv) => sv.specialty_id === spec.id);
    const specDoctors = data.doctors.filter((d) => d.specialty_id === spec.id);

    return (
      <PublicShell
        contact={data.contact}
        whatsappNumber={data.whatsappNumber}
        specialties={data.specialties}
      >
        <section className="py-12 bg-gradient-to-br from-[#FAF8FD] to-[#EDE7F7] border-b border-[#DCD1EE]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-4">
            <ClinicBackLink
              href="/specialties"
              locale={locale}
              label={locale === 'ar' ? 'جميع التخصصات والخدمات' : 'All Specialties & Services'}
            />
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-white border border-[#DCD1EE] text-[#441A8D] flex items-center justify-center shrink-0">
                <SpecialtyIcon iconKey={spec.icon_key} className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h1 className="text-3xl font-extrabold text-[#441A8D]">
                  {locale === 'ar' ? spec.name_ar : spec.name_en}
                </h1>
                <p className="text-base text-slate-700 max-w-3xl leading-relaxed">
                  {locale === 'ar' ? spec.overview_ar : spec.overview_en}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="py-12 bg-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-6">
              <h2 className="text-xl font-extrabold text-[#0F172A]">
                {locale === 'ar' ? 'الخدمات المتاحة في العيادة' : 'Configured Clinic Services'}
              </h2>
              {specServices.length > 0 ? (
                <div className="space-y-3">
                  {specServices.map((sv) => (
                    <Link
                      key={sv.id}
                      href={`/appointments?specialty=${spec.id}`}
                      className={`group ${INTERACTIVE_CARD_CLASS} p-4 sm:p-5 flex items-center justify-between gap-4`}
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="font-bold text-slate-900 group-hover:text-[#441A8D] transition-colors">
                          {locale === 'ar' ? sv.name_ar : sv.name_en}
                        </p>
                        <p className="text-xs text-slate-500 flex items-center gap-2 tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-[#206EB6]" />
                          <span>
                            {sv.duration_minutes} {locale === 'ar' ? 'دقيقة' : 'min'}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-end tabular-nums">
                          {sv.default_price_piastres > 0 ? (
                            <span className="font-bold text-[#441A8D]">
                              {formatCurrency(sv.default_price_piastres, sv.currency, locale)}
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-slate-500">
                              {locale === 'ar' ? 'التعريفة تحددها الإدارة' : 'Tariff configured by clinic'}
                            </span>
                          )}
                          <span className="block text-[11px] font-bold text-[#650B96] mt-0.5">
                            {locale === 'ar' ? 'احجز الآن' : 'Book visit'}
                          </span>
                        </div>
                        <span className="w-8 h-8 rounded-full bg-[#F4F1FA] text-[#441A8D] group-hover:bg-[#441A8D] group-hover:text-white flex items-center justify-center transition-colors">
                          <DirectionalArrow locale={locale} className="w-4 h-4" />
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className={`${STATIC_INFO_CARD_CLASS} p-5 text-sm text-slate-600 leading-relaxed`}>
                    {locale === 'ar'
                      ? 'يتم نشر قائمة الخدمات والتعريفات المعتمدة لهذه العيادة فور تفعيلها من إدارة عيادات بروميد.'
                      : 'Detailed clinic services and approved tariffs for this specialty appear once published by Promed Clinics administration.'}
                  </div>
                  <Link
                    href={`/appointments?specialty=${spec.id}`}
                    className={`group ${INTERACTIVE_CARD_CLASS} p-5 flex items-center justify-between gap-4`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-[#F4F1FA] border border-[#DCD1EE] group-hover:bg-[#441A8D] group-hover:border-[#441A8D] text-[#441A8D] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                        <Calendar className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-[#0F172A] group-hover:text-[#441A8D] transition-colors">
                          {locale === 'ar' ? `حجز استشارة في ${spec.name_ar}` : `Book Consultation — ${spec.name_en}`}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {locale === 'ar'
                            ? 'اختر الموعد المتاح وتابع تأكيد الحجز مباشرة'
                            : 'Check available clinic slots and request your appointment'}
                        </p>
                      </div>
                    </div>
                    <span className="w-9 h-9 rounded-full bg-[#F4F1FA] text-[#441A8D] group-hover:bg-[#441A8D] group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                      <DirectionalArrow locale={locale} className="w-4 h-4" />
                    </span>
                  </Link>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-5">
              <h2 className="text-xl font-extrabold text-[#0F172A]">
                {locale === 'ar' ? 'جدول العيادة والأطباء' : 'Clinicians & Schedules'}
              </h2>
              {specDoctors.length > 0 ? (
                specDoctors.map((doc) => (
                  <DoctorCard
                    key={doc.id}
                    doctor={doc}
                    locale={locale}
                    compact
                    bookLabel={t.nav.bookAppointment}
                    profileLabel={locale === 'ar' ? 'عرض الملف والجدول' : 'View Profile & Schedule'}
                    verifiedLabel={t.common.verified}
                    pendingLabel={
                      locale === 'ar'
                        ? 'جدول العيادة مفعل — بيانات الطبيب قيد الاعتماد من الإدارة'
                        : 'Clinic schedule active — clinician profile pending clinic confirmation'
                    }
                  />
                ))
              ) : (
                <div className={`${STATIC_INFO_CARD_CLASS} p-5 space-y-3`}>
                  <p className="text-sm font-bold text-[#441A8D]">
                    {locale === 'ar' ? 'ملفات الأطباء قيد التحديث الإداري' : 'Clinician Profiles Pending Verification'}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {locale === 'ar'
                      ? 'لا تعرض المنصة أسماء الأطباء أو مؤهلاتهم قبل اعتمادها من إدارة العيادة. يمكنك متابعة الحجز في العيادة أو استعراض دليل الأطباء.'
                      : 'Promed Clinics publishes practitioner names and credentials only after administrative verification.'}
                  </p>
                  <Link
                    href="/doctors"
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-[#DCD1EE] bg-white text-xs font-bold text-[#441A8D] hover:border-[#441A8D] hover:bg-[#F4F1FA] active:scale-[0.98] transition-all"
                  >
                    <span>{t.nav.doctors}</span>
                    <DirectionalArrow locale={locale} className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}
            </div>
          </div>
        </section>
      </PublicShell>
    );
  }

  return (
    <PublicShell
      contact={data.contact}
      whatsappNumber={data.whatsappNumber}
      specialties={data.specialties}
    >
      <section className="py-12 bg-gradient-to-br from-[#FAF8FD] to-[#EDE7F7] border-b border-[#DCD1EE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-3">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#441A8D]">{t.nav.services}</h1>
          <p className="text-base text-slate-700 max-w-2xl">{t.specialtiesSection.description}</p>
        </div>
      </section>

      <section className="py-12 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {data.specialties.map((sp) => (
            <SpecialtyCard
              key={sp.id}
              specialty={sp}
              locale={locale}
              actionLabel={t.specialtiesSection.viewSpecialty}
            />
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
