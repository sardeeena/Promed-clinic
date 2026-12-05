'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, Calendar, CheckCircle2, Clock } from 'lucide-react';
import { useI18n } from '@/components/AppProviders';
import { PublicShell } from '@/components/PublicShell';
import { SpecialtyIcon } from '@/components/SpecialtyIcon';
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
  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;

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
            <Link href="/specialties" className="text-sm font-bold text-[#441A8D] hover:underline">
              {locale === 'ar' ? '← جميع التخصصات والخدمات' : '← All Specialties & Services'}
            </Link>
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
              <div className="space-y-3">
                {specServices.map((sv) => (
                  <div
                    key={sv.id}
                    className="rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <p className="font-bold text-slate-900">{locale === 'ar' ? sv.name_ar : sv.name_en}</p>
                      <p className="text-xs text-slate-500 flex items-center gap-2 tabular-nums">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {sv.duration_minutes} {locale === 'ar' ? 'دقيقة' : 'min'}
                        </span>
                      </p>
                    </div>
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
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-5">
              <h2 className="text-xl font-extrabold text-[#0F172A]">
                {locale === 'ar' ? 'جدول العيادة والأطباء' : 'Clinicians & Schedules'}
              </h2>
              {specDoctors.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-2xl border border-[#DCD1EE] bg-[#FAF8FD] p-5 space-y-3"
                >
                  <p className="font-bold text-[#441A8D]">
                    {locale === 'ar' ? doc.display_name_ar : doc.display_name_en}
                  </p>
                  <p className="text-xs text-slate-600">
                    {locale === 'ar' ? doc.bio_ar : doc.bio_en}
                  </p>
                  <div className="flex gap-2">
                    <Link
                      href={`/appointments?specialty=${spec.id}&doctor=${doc.id}`}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#650B96] hover:bg-[#441A8D] text-white text-xs font-bold transition-colors"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>{t.nav.bookAppointment}</span>
                    </Link>
                    <Link
                      href={`/doctors/${doc.id}`}
                      className="inline-flex items-center px-4 py-2.5 rounded-full border border-[#DCD1EE] bg-white text-xs font-bold text-[#441A8D]"
                    >
                      {locale === 'ar' ? 'المواعيد' : 'View Schedule'}
                    </Link>
                  </div>
                </div>
              ))}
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
            <Link
              key={sp.id}
              href={`/specialties/${sp.slug}`}
              className="group rounded-2xl border border-[#ECE6F6] p-6 hover:border-[#650B96] hover:shadow-md transition-all flex flex-col justify-between gap-4 bg-white"
            >
              <div className="space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#F4F1FA] group-hover:bg-[#441A8D] text-[#441A8D] group-hover:text-white flex items-center justify-center transition-colors">
                  <SpecialtyIcon iconKey={sp.icon_key} className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-extrabold text-[#0F172A] group-hover:text-[#441A8D]">
                  {locale === 'ar' ? sp.name_ar : sp.name_en}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {locale === 'ar' ? sp.short_desc_ar : sp.short_desc_en}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#650B96]">
                <CheckCircle2 className="w-4 h-4" />
                <span>{t.specialtiesSection.viewSpecialty}</span>
                <ArrowIcon className="w-3.5 h-3.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
