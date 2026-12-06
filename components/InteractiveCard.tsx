'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ShieldAlert,
  UserRound,
} from 'lucide-react';
import { SpecialtyIcon } from './SpecialtyIcon';
import {
  INTERACTIVE_CARD_CLASS,
  INTERACTIVE_ITEM_CLASS,
  STATIC_INFO_CARD_CLASS,
} from '@/lib/interactive-ui';
import type { PublicClinicBundle } from '@/lib/public-data';

export { INTERACTIVE_CARD_CLASS, INTERACTIVE_ITEM_CLASS, STATIC_INFO_CARD_CLASS };

export function DirectionalArrow({
  locale,
  className = 'w-4 h-4 shrink-0',
}: {
  locale: 'ar' | 'en';
  className?: string;
}) {
  const Icon = locale === 'ar' ? ArrowLeft : ArrowRight;
  return <Icon className={className} aria-hidden="true" />;
}

export function DirectionalChevron({
  locale,
  className = 'w-4 h-4 shrink-0',
}: {
  locale: 'ar' | 'en';
  className?: string;
}) {
  const Icon = locale === 'ar' ? ChevronLeft : ChevronRight;
  return <Icon className={className} aria-hidden="true" />;
}

export function ClinicBackLink({
  href,
  label,
  locale,
  className = '',
}: {
  href: string;
  label: string;
  locale: 'ar' | 'en';
  className?: string;
}) {
  const BackIcon = locale === 'ar' ? ArrowRight : ArrowLeft;
  return (
    <Link
      href={href}
      className={`inline-flex items-center gap-2 min-h-[44px] px-3 py-2 -ms-3 rounded-xl text-sm font-bold text-[#441A8D] hover:bg-[#F4F1FA] hover:text-[#650B96] active:scale-[0.98] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D] ${className}`}
    >
      <BackIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
}

type SpecialtyItem = PublicClinicBundle['specialties'][number];
type DoctorItem = PublicClinicBundle['doctors'][number];

export function SpecialtyCard({
  specialty,
  locale,
  variant = 'full',
  actionLabel,
}: {
  specialty: SpecialtyItem;
  locale: 'ar' | 'en';
  variant?: 'compact' | 'full';
  actionLabel: string;
}) {
  const title = locale === 'ar' ? specialty.name_ar : specialty.name_en;
  const description = locale === 'ar' ? specialty.short_desc_ar : specialty.short_desc_en;

  if (variant === 'compact') {
    return (
      <Link
        href={`/specialties/${specialty.slug}`}
        className={`group ${INTERACTIVE_CARD_CLASS} p-4 sm:p-5 flex flex-col items-center justify-between text-center min-h-[152px] gap-2.5`}
      >
        <div className="w-12 h-12 rounded-2xl bg-[#F4F1FA] border border-[#DCD1EE] group-hover:bg-[#441A8D] group-hover:border-[#441A8D] group-active:bg-[#441A8D] text-[#441A8D] group-hover:text-white group-active:text-white flex items-center justify-center transition-colors">
          <SpecialtyIcon iconKey={specialty.icon_key} className="w-6 h-6" />
        </div>
        <h3 className="text-xs sm:text-sm font-bold text-[#0F172A] group-hover:text-[#441A8D] leading-snug">
          {title}
        </h3>
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#650B96] group-hover:text-[#441A8D]">
          <span>{actionLabel}</span>
          <DirectionalArrow
            locale={locale}
            className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 motion-safe:group-hover:translate-x-0.5 rtl:motion-safe:group-hover:-translate-x-0.5"
          />
        </span>
      </Link>
    );
  }

  return (
    <Link
      href={`/specialties/${specialty.slug}`}
      className={`group ${INTERACTIVE_CARD_CLASS} p-6 flex flex-col justify-between gap-4`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#F4F1FA] border border-[#DCD1EE] group-hover:bg-[#441A8D] group-hover:border-[#441A8D] text-[#441A8D] group-hover:text-white flex items-center justify-center transition-colors shrink-0">
            <SpecialtyIcon iconKey={specialty.icon_key} className="w-6 h-6" />
          </div>
          <span className="w-8 h-8 rounded-full bg-[#F4F1FA] text-[#441A8D] group-hover:bg-[#441A8D] group-hover:text-white flex items-center justify-center transition-colors shrink-0">
            <DirectionalChevron locale={locale} className="w-4 h-4" />
          </span>
        </div>
        <h2 className="text-lg font-extrabold text-[#0F172A] group-hover:text-[#441A8D] transition-colors">
          {title}
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
      </div>
      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#441A8D] group-hover:text-[#650B96]">
        <span>{actionLabel}</span>
        <DirectionalArrow
          locale={locale}
          className="w-4 h-4 shrink-0 transition-transform duration-200 motion-safe:group-hover:translate-x-1 rtl:motion-safe:group-hover:-translate-x-1"
        />
      </div>
    </Link>
  );
}

export function DoctorCard({
  doctor,
  locale,
  bookLabel,
  profileLabel,
  verifiedLabel,
  pendingLabel,
  compact = false,
}: {
  doctor: DoctorItem;
  locale: 'ar' | 'en';
  bookLabel: string;
  profileLabel: string;
  verifiedLabel: string;
  pendingLabel: string;
  compact?: boolean;
}) {
  const displayName = locale === 'ar' ? doctor.display_name_ar : doctor.display_name_en;
  const specialtyName = locale === 'ar' ? doctor.specialty_name_ar : doctor.specialty_name_en;
  const qualifications = locale === 'ar' ? doctor.qualifications_ar : doctor.qualifications_en;
  const bio = locale === 'ar' ? doctor.bio_ar : doctor.bio_en;

  return (
    <article
      className={`group relative ${INTERACTIVE_CARD_CLASS} ${compact ? 'p-5' : 'p-6'} flex flex-col justify-between gap-4`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-[#F4F1FA] border border-[#DCD1EE] group-hover:bg-[#441A8D] group-hover:border-[#441A8D] text-[#441A8D] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
              <UserRound className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#206EB6] truncate">{specialtyName}</p>
              <h2 className="text-base font-extrabold text-[#0F172A] group-hover:text-[#441A8D] leading-snug transition-colors">
                <Link
                  href={`/doctors/${doctor.id}`}
                  className="focus:outline-none after:content-[''] after:absolute after:inset-0 after:rounded-2xl after:z-0 focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[#441A8D]"
                >
                  {displayName}
                </Link>
              </h2>
            </div>
          </div>

          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-full bg-[#F4F1FA] text-[#441A8D] group-hover:bg-[#441A8D] group-hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <DirectionalChevron locale={locale} className="w-4 h-4" />
          </span>
        </div>

        {doctor.is_verified_profile ? (
          <div className="space-y-1.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-0.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{verifiedLabel}</span>
            </span>
            {qualifications && <p>{qualifications}</p>}
            <p className="font-semibold text-slate-700">{doctor.languages_spoken}</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{pendingLabel}</span>
            </p>
            {compact && bio && <p className="text-xs text-slate-600 leading-relaxed">{bio}</p>}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-100">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#441A8D] group-hover:text-[#650B96]">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{profileLabel}</span>
          <DirectionalArrow
            locale={locale}
            className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 motion-safe:group-hover:translate-x-0.5 rtl:motion-safe:group-hover:-translate-x-0.5"
          />
        </span>

        {doctor.is_verified_profile ? (
          <Link
            href={`/appointments?specialty=${doctor.specialty_id}&doctor=${doctor.id}`}
            className="relative z-10 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-[#650B96] hover:bg-[#441A8D] active:scale-[0.98] text-white text-xs font-bold shadow-xs transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D]"
          >
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>{bookLabel}</span>
          </Link>
        ) : (
          <span
            aria-disabled="true"
            title={pendingLabel}
            className="relative z-10 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 text-xs font-bold cursor-not-allowed"
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>{pendingLabel}</span>
          </span>
        )}
      </div>
    </article>
  );
}
