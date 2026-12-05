'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCheck2,
  Globe,
  Handshake,
  HeartPulse,
  ShieldCheck,
  ShieldPlus,
  Users,
} from 'lucide-react';
import { useI18n } from './AppProviders';
import { PublicShell } from './PublicShell';
import { SpecialtyIcon } from './SpecialtyIcon';
import { AppointmentBookingWidget } from './AppointmentBookingWidget';
import { PROMED_ASSETS } from '@/lib/tokens';
import type { PublicClinicBundle } from '@/lib/public-data';

export function HomePageClient({ data }: { data: PublicClinicBundle }) {
  const { locale, t } = useI18n();
  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;
  const ChevronIcon = locale === 'ar' ? ChevronLeft : ChevronRight;

  const featureIcons = [ShieldPlus, Users, Clock, Globe, Handshake];

  return (
    <PublicShell
      contact={data.contact}
      whatsappNumber={data.whatsappNumber}
      specialties={data.specialties}
    >
      {/* 3. Approved Hero Section with Bilingual Clinic Identity & Doctor/Clinic Visual */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#FAF8FD] via-[#F2ECF9] to-[#E6DCF5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-16 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-6 items-center">
            {/* Hero Text & 6-Specialty Checklist */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-6 space-y-5 z-10"
            >
              <div className="space-y-2">
                <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-[#441A8D] leading-tight text-balance">
                  {t.brand.nameAr}
                  <span className="block text-2xl sm:text-3xl lg:text-[34px] font-bold text-[#481994] mt-1">
                    {t.brand.nameEn}
                  </span>
                </h1>
                <p className="text-lg sm:text-xl font-bold text-[#650B96] pt-0.5">
                  {t.brand.tagline}
                </p>
              </div>

              <div className="w-24 h-1 rounded-full bg-[#650B96]" aria-hidden="true" />

              {/* 2-Column Specialty Highlights matching reference */}
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 pt-1">
                {data.specialties.slice(0, 6).map((sp) => (
                  <li key={sp.id}>
                    <Link
                      href={`/specialties/${sp.slug}`}
                      className="inline-flex items-center gap-2 text-sm sm:text-[15px] font-semibold text-[#0F172A] hover:text-[#441A8D] transition-colors"
                    >
                      <CheckCircle2 className="w-4.5 h-4.5 text-[#650B96] shrink-0" />
                      <span>{locale === 'ar' ? sp.name_ar : sp.name_en}</span>
                    </Link>
                  </li>
                ))}
              </ul>

              {/* Dual Hero Actions matching reference */}
              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <a
                  href="#quick-booking"
                  className="inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-[#650B96] hover:bg-[#441A8D] text-white font-bold text-sm sm:text-base shadow-md transition-colors"
                >
                  <Calendar className="w-4.5 h-4.5 shrink-0" />
                  <span>{t.hero.bookNow}</span>
                </a>
                <Link
                  href="/about"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full border-2 border-[#650B96] text-[#441A8D] hover:bg-[#441A8D] hover:text-white font-bold text-sm sm:text-base transition-colors"
                >
                  <span className="w-5 h-5 rounded-full bg-[#441A8D] text-white inline-flex items-center justify-center">
                    <ChevronIcon className="w-3.5 h-3.5" />
                  </span>
                  <span>{t.hero.learnMore}</span>
                </Link>
              </div>
            </motion.div>

            {/* Doctor Portrait & Hurghada Clinic Exterior Visual */}
            <div className="lg:col-span-6 relative">
              <div className="relative rounded-3xl overflow-hidden shadow-xl border border-white/80 bg-white aspect-[870/425]">
                <Image
                  src={PROMED_ASSETS.heroVisual}
                  alt="Promed Clinics physician and modern clinic building in Hurghada"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover object-center"
                  referrerPolicy="no-referrer"
                />
                {/* Soft inner edge blend */}
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#441A8D]/10 via-transparent to-transparent"
                  aria-hidden="true"
                />
                {/* Dynamic Bilingual Frosted Glass Badge sized to cleanly cover the lower-right area */}
                <div className="absolute bottom-[7.8%] right-[1.1%] w-[31.2%] h-[26.5%] bg-white/[0.97] backdrop-blur-md rounded-xl sm:rounded-2xl px-1.5 sm:px-3.5 py-1 sm:py-1.5 shadow-lg border border-[#DCD1EE] flex items-center justify-center gap-1.5 sm:gap-2.5">
                  <div className="w-5 h-5 sm:w-9 sm:h-9 rounded-md sm:rounded-xl bg-[#441A8D] text-white flex items-center justify-center shrink-0">
                    <HeartPulse className="w-3 h-3 sm:w-5 sm:h-5" />
                  </div>
                  <div className="leading-[1.15] min-w-0">
                    <p className="text-[8.5px] sm:text-xs lg:text-sm font-extrabold text-[#441A8D] whitespace-nowrap">
                      {t.brand.priorityTitle}
                    </p>
                    <p className="text-[8.5px] sm:text-xs lg:text-sm font-bold text-[#650B96] whitespace-nowrap">
                      {t.brand.prioritySub}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Floating Quality-Care & Patient-Support Feature Strip */}
      <section className="relative z-20 -mt-8 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto bg-white rounded-2xl shadow-lg border border-[#ECE6F6] divide-y md:divide-y-0 md:divide-x md:rtl:divide-x-reverse divide-slate-200 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5">
          {t.hero.features.map((feat, idx) => {
            const Icon = featureIcons[idx] ?? ShieldPlus;
            return (
              <div key={feat.title} className="p-4 sm:p-5 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F4F1FA] text-[#441A8D] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0F172A] leading-snug">{feat.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-snug">{feat.subtitle}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Specialties Grid & Quick Appointment Booking Panel */}
      <section id="quick-booking" className="py-14 sm:py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Intro */}
            <div className="lg:col-span-4 space-y-4">
              <div className="flex items-center gap-3">
                <span className="w-9 h-0.5 bg-[#650B96]" aria-hidden="true" />
                <span className="text-sm font-bold text-[#650B96]">
                  {t.specialtiesSection.kicker}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] leading-tight text-balance">
                {t.specialtiesSection.heading}
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                {t.specialtiesSection.description}
              </p>
              <div className="pt-2">
                <Link
                  href="/specialties"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border-2 border-[#441A8D] text-[#441A8D] hover:bg-[#441A8D] hover:text-white text-sm font-bold transition-colors"
                >
                  <span>{t.specialtiesSection.exploreServices}</span>
                  <ArrowIcon className="w-4 h-4 shrink-0" />
                </Link>
              </div>
            </div>

            {/* Center 3x2 Specialty Cards */}
            <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
              {data.specialties.slice(0, 6).map((sp) => (
                <Link
                  key={sp.id}
                  href={`/specialties/${sp.slug}`}
                  className="group bg-white rounded-2xl p-4 sm:p-5 border border-[#ECE6F6] shadow-sm hover:shadow-md hover:border-[#650B96] transition-all flex flex-col items-center justify-center text-center min-h-[138px]"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#F4F1FA] group-hover:bg-[#441A8D] text-[#441A8D] group-hover:text-white flex items-center justify-center transition-colors mb-3">
                    <SpecialtyIcon iconKey={sp.icon_key} className="w-6 h-6" />
                  </div>
                  <h3 className="text-xs sm:text-sm font-bold text-[#0F172A] group-hover:text-[#441A8D] leading-snug">
                    {locale === 'ar' ? sp.name_ar : sp.name_en}
                  </h3>
                </Link>
              ))}
            </div>

            {/* Right Interactive Booking Widget */}
            <div className="lg:col-span-3">
              <AppointmentBookingWidget
                specialties={data.specialties}
                doctors={data.doctors}
                compact
              />
            </div>
          </div>
        </div>
      </section>

      {/* 6. Trusted Healthcare in Hurghada Banner Strip */}
      <section className="py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="relative rounded-3xl overflow-hidden bg-[#F4F1FA] border border-[#DCD1EE] shadow-sm grid grid-cols-1 md:grid-cols-12 items-center">
            <div className="md:col-span-4 relative h-44 md:h-48">
              <Image
                src={PROMED_ASSETS.hurghadaCoastBanner}
                alt="Hurghada Red Sea coast"
                fill
                sizes="(max-width: 768px) 100vw, 33vw"
                className="object-cover"
                referrerPolicy="no-referrer"
              />
            </div>

            <div className="md:col-span-8 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-white text-[#441A8D] shadow-xs border border-[#DCD1EE] flex items-center justify-center shrink-0">
                  <HeartPulse className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#441A8D]">
                    {t.hurghadaBanner.title}
                  </h2>
                  <p className="text-sm text-slate-700 mt-0.5">{t.hurghadaBanner.subtitle}</p>
                </div>
              </div>

              <Link
                href="/contact"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white hover:bg-[#441A8D] text-[#441A8D] hover:text-white border-2 border-[#441A8D] text-sm font-bold transition-colors whitespace-nowrap shrink-0"
              >
                <span>{t.hurghadaBanner.contactUs}</span>
                <ArrowIcon className="w-4 h-4 shrink-0" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 7. International Patient Support & Insurance Assistance Section */}
      <section className="py-14 bg-[#F8FAFC] border-y border-slate-200/70 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-sm font-bold text-[#206EB6]">{t.internationalSection.kicker}</p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] leading-tight text-balance">
                {t.internationalSection.title}
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                {t.internationalSection.description}
              </p>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs sm:text-sm text-amber-900 leading-relaxed">
                {t.internationalSection.disclaimer}
              </div>
              <div className="pt-1">
                <Link
                  href="/insurance"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#206EB6] hover:bg-[#195a96] text-white text-sm font-bold transition-colors"
                >
                  <span>{t.internationalSection.ctaEnquiry}</span>
                  <ArrowIcon className="w-4 h-4 shrink-0" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#F4F1FA] text-[#441A8D] flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[#0F172A]">
                  {t.internationalSection.directBillingTitle}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {t.internationalSection.directBillingDesc}
                </p>
              </div>

              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#EBF4FC] text-[#206EB6] flex items-center justify-center">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[#0F172A]">
                  {t.internationalSection.reimbursementTitle}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {t.internationalSection.reimbursementDesc}
                </p>
              </div>

              <div className="sm:col-span-2 bg-white rounded-2xl p-6 border border-[#DCD1EE] shadow-xs space-y-3">
                <h3 className="text-base font-bold text-[#441A8D]">
                  {t.internationalSection.requiredDocsTitle}
                </h3>
                <ul className="space-y-2 text-sm text-slate-700">
                  {t.internationalSection.requiredDocs.map((docItem) => (
                    <li key={docItem} className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-[#206EB6] mt-0.5 shrink-0" />
                      <span>{docItem}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Why Choose Promed & Health Education Articles */}
      <section className="py-14 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-sm font-bold text-[#650B96]">{t.whyChoose.kicker}</p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] text-balance">
              {t.whyChoose.title}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {t.whyChoose.cards.map((card, i) => (
              <div
                key={card.title}
                className="rounded-2xl border border-[#ECE6F6] bg-[#FAF8FD] p-6 space-y-2.5"
              >
                <span className="text-xs font-mono font-bold text-[#206EB6]">0{i + 1}.</span>
                <h3 className="text-lg font-bold text-[#441A8D]">{card.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{card.desc}</p>
              </div>
            ))}
          </div>

          {data.articles.length > 0 && (
            <div className="pt-4 border-t border-slate-100 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-xl font-extrabold text-[#0F172A]">{t.nav.healthTips}</h3>
                <Link
                  href="/articles"
                  className="text-sm font-bold text-[#441A8D] hover:underline inline-flex items-center gap-1"
                >
                  <span>{locale === 'ar' ? 'جميع المقالات' : 'View All Articles'}</span>
                  <ArrowIcon className="w-4 h-4" />
                </Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {data.articles.slice(0, 3).map((art) => (
                  <Link
                    key={art.id}
                    href={`/articles?slug=${art.slug}`}
                    className="rounded-2xl border border-slate-200 p-5 hover:border-[#650B96] hover:shadow-sm transition-all flex flex-col justify-between gap-3 bg-white"
                  >
                    <div className="space-y-2">
                      <p className="text-xs text-[#206EB6] font-semibold">
                        {(locale === 'ar' ? art.specialty_name_ar : art.specialty_name_en) ||
                          (locale === 'ar' ? 'توعية صحية' : 'Health Education')}
                      </p>
                      <h4 className="text-base font-bold text-[#0F172A] leading-snug">
                        {locale === 'ar' ? art.title_ar : art.title_en}
                      </h4>
                      <p className="text-sm text-slate-600 line-clamp-2">
                        {locale === 'ar' ? art.summary_ar : art.summary_en}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-[#441A8D] inline-flex items-center gap-1">
                      <span>{locale === 'ar' ? 'اقرأ المزيد' : 'Read guidance'}</span>
                      <ArrowIcon className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
