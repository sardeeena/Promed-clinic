'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Calendar, CheckCircle2, Clock, Languages, ShieldAlert, UserRound } from 'lucide-react';
import { useI18n } from '@/components/AppProviders';
import { PublicShell } from '@/components/PublicShell';
import { ClinicBackLink, DoctorCard, SpecialtyCard } from '@/components/InteractiveCard';
import type { PublicClinicBundle } from '@/lib/public-data';

const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function DoctorsView({
  data,
  selectedDoctorId,
}: {
  data: PublicClinicBundle;
  selectedDoctorId?: string;
}) {
  const { locale, t } = useI18n();
  const [specialtyFilter, setSpecialtyFilter] = useState<string | 'all'>('all');

  const singleDoctor = selectedDoctorId
    ? data.doctors.find((d) => d.id === selectedDoctorId) ?? null
    : null;

  const filtered = useMemo(
    () =>
      specialtyFilter === 'all'
        ? data.doctors
        : data.doctors.filter((d) => d.specialty_id === specialtyFilter),
    [data.doctors, specialtyFilter]
  );

  if (singleDoctor) {
    const schedules = data.doctorSchedules.filter((s) => s.doctor_id === singleDoctor.id);
    return (
      <PublicShell
        contact={data.contact}
        whatsappNumber={data.whatsappNumber}
        specialties={data.specialties}
      >
        <section className="py-12 bg-[#FAF8FD] border-b border-[#DCD1EE]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
            <ClinicBackLink
              href="/doctors"
              locale={locale}
              label={locale === 'ar' ? 'العودة إلى دليل الأطباء' : 'Back to Doctor Directory'}
            />

            <div className="bg-white rounded-3xl border border-[#DCD1EE] shadow-sm p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              <div className="md:col-span-4 flex flex-col items-center text-center p-6 rounded-2xl bg-[#F4F1FA] border border-[#DCD1EE]">
                <div className="w-24 h-24 rounded-full bg-white text-[#441A8D] border-2 border-[#DCD1EE] flex items-center justify-center mb-4">
                  <UserRound className="w-12 h-12" />
                </div>
                <span className="text-xs font-bold text-[#206EB6]">
                  {locale === 'ar' ? singleDoctor.specialty_name_ar : singleDoctor.specialty_name_en}
                </span>
                <h1 className="text-xl font-extrabold text-[#0F172A] mt-1">
                  {locale === 'ar' ? singleDoctor.display_name_ar : singleDoctor.display_name_en}
                </h1>
                {singleDoctor.is_verified_profile ? (
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t.common.verified}</span>
                  </span>
                ) : (
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{t.common.pendingConfirmation}</span>
                  </span>
                )}
              </div>

              <div className="md:col-span-8 space-y-5">
                {singleDoctor.is_verified_profile ? (
                  <>
                    {(singleDoctor.qualifications_en || singleDoctor.qualifications_ar) && (
                      <div>
                        <h2 className="text-sm font-bold text-[#441A8D] mb-1">
                          {locale === 'ar' ? 'المؤهلات المعتمدة' : 'Verified Qualifications'}
                        </h2>
                        <p className="text-sm text-slate-700">
                          {locale === 'ar' ? singleDoctor.qualifications_ar : singleDoctor.qualifications_en}
                        </p>
                      </div>
                    )}
                    <div className="flex items-center gap-2 text-sm text-slate-700">
                      <Languages className="w-4 h-4 text-[#206EB6]" />
                      <span>
                        {locale === 'ar' ? 'اللغات:' : 'Languages:'} {singleDoctor.languages_spoken}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
                    {locale === 'ar'
                      ? 'ملف العيادة التخصصية هذا متاح للحجز، وسيتم نشر اسم الطبيب والمؤهلات المعتمدة فور تأكيدها من إدارة عيادات بروميد.'
                      : 'This specialty clinic schedule is open for appointments. Specific practitioner names and verified qualifications will be published once confirmed by Promed Clinics administration.'}
                  </div>
                )}

                <div>
                  <h2 className="text-sm font-bold text-[#441A8D] mb-2 flex items-center gap-1.5">
                    <Clock className="w-4 h-4" />
                    <span>{locale === 'ar' ? 'جدول المواعيد الأسبوعي' : 'Weekly Clinic Schedule'}</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {schedules.map((sch) => (
                      <div
                        key={`${sch.day_of_week}-${sch.start_time}`}
                        className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 text-sm tabular-nums"
                      >
                        <span className="font-semibold text-slate-800">
                          {locale === 'ar' ? DAYS_AR[sch.day_of_week] : DAYS_EN[sch.day_of_week]}
                        </span>
                        <span className="text-slate-600">
                          {sch.start_time} – {sch.end_time}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-2">
                  <Link
                    href={`/appointments?specialty=${singleDoctor.specialty_id}&doctor=${singleDoctor.id}`}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#650B96] hover:bg-[#441A8D] text-white text-sm font-bold transition-colors"
                  >
                    <Calendar className="w-4 h-4" />
                    <span>{t.nav.bookAppointment}</span>
                  </Link>
                </div>
              </div>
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
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-4">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#441A8D]">{t.nav.doctors}</h1>
          <p className="text-base text-slate-700 max-w-2xl">
            {locale === 'ar'
              ? 'استعرض العيادات التخصصية والأطباء المعتمدين. لا تنشر المنصة أي مؤهلات أو أسماء غير مؤكدة من إدارة العيادة.'
              : 'Browse our medical clinics and verified clinicians. Promed Clinics publishes practitioner names and qualifications only after administrative verification.'}
          </p>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSpecialtyFilter('all')}
              aria-pressed={specialtyFilter === 'all'}
              className={`min-h-[44px] px-4 py-2 rounded-full text-xs sm:text-sm font-semibold border transition-all cursor-pointer active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D] ${
                specialtyFilter === 'all'
                  ? 'bg-[#441A8D] text-white border-[#441A8D] shadow-xs'
                  : 'bg-white text-slate-700 border-[#DCD1EE] hover:border-[#441A8D] hover:text-[#441A8D]'
              }`}
            >
              {locale === 'ar' ? 'جميع التخصصات' : 'All Specialties'}
            </button>
            {data.specialties.map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => setSpecialtyFilter(sp.id)}
                aria-pressed={specialtyFilter === sp.id}
                className={`min-h-[44px] px-4 py-2 rounded-full text-xs sm:text-sm font-semibold border transition-all cursor-pointer active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D] ${
                  specialtyFilter === sp.id
                    ? 'bg-[#441A8D] text-white border-[#441A8D] shadow-xs'
                    : 'bg-white text-slate-700 border-[#DCD1EE] hover:border-[#441A8D] hover:text-[#441A8D]'
                }`}
              >
                {locale === 'ar' ? sp.name_ar : sp.name_en}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="py-12 bg-white">
        {filtered.length > 0 ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((doc) => (
              <DoctorCard
                key={doc.id}
                doctor={doc}
                locale={locale}
                bookLabel={t.nav.bookAppointment}
                profileLabel={locale === 'ar' ? 'عرض الملف والجدول' : 'View Profile & Schedule'}
                verifiedLabel={t.common.verified}
                pendingLabel={
                  locale === 'ar'
                    ? 'جدول العيادة مفعل — بيانات الطبيب قيد الاعتماد من الإدارة'
                    : 'Clinic schedule active — clinician profile pending clinic confirmation'
                }
              />
            ))}
          </div>
        ) : (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="rounded-2xl border border-[#ECE6F6] bg-[#FAF8FD] p-6 text-center space-y-2">
              <p className="text-sm font-bold text-[#441A8D]">
                {locale === 'ar'
                  ? 'يتم عرض ملفات الأطباء المعتمدين فور ربط قاعدة البيانات وتأكيد الإدارة.'
                  : 'Verified clinician profiles appear here once connected and confirmed by Promed Clinics administration.'}
              </p>
              <p className="text-xs sm:text-sm text-slate-600">
                {locale === 'ar'
                  ? 'يمكنك استعراض العيادات التخصصية المتاحة أو حجز موعدك مباشرة:'
                  : 'Browse our active specialty clinics below or proceed directly to appointment scheduling:'}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {data.specialties
                .filter((sp) => specialtyFilter === 'all' || sp.id === specialtyFilter)
                .map((sp) => (
                  <SpecialtyCard
                    key={sp.id}
                    specialty={sp}
                    locale={locale}
                    actionLabel={t.specialtiesSection.viewSpecialty}
                  />
                ))}
            </div>
          </div>
        )}
      </section>
    </PublicShell>
  );
}
