'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
  Calendar,
  ChevronDown,
  Mail,
  MapPin,
  Menu,
  Phone,
  X,
} from 'lucide-react';
import { useI18n } from './AppProviders';
import { PROMED_ASSETS } from '@/lib/tokens';

export interface PublicSpecialtySummary {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
}

export interface PublicContactSummary {
  phonePrimary: string;
  phoneSecondary: string;
  email: string;
  addressEn: string;
  addressAr: string;
}

export function PublicHeader({
  specialties = [],
  contact,
}: {
  specialties?: PublicSpecialtySummary[];
  contact: PublicContactSummary;
}) {
  const { locale, setLocale, t } = useI18n();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);

  const navItems = [
    { href: '/', label: t.nav.home },
    { href: '/about', label: t.nav.about },
    { href: '/doctors', label: t.nav.doctors },
    { href: '/specialties', label: t.nav.services, hasDropdown: true },
    { href: '/appointments', label: t.nav.appointments },
    { href: '/insurance', label: t.nav.insurance },
    { href: '/articles', label: t.nav.healthTips },
    { href: '/contact', label: t.nav.contact },
  ];

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="w-full bg-white shadow-xs">
      {/* 1. Approved Purple Top Contact Information Bar */}
      <div className="bg-[#441A8D] text-white text-xs sm:text-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3 sm:gap-5">
            <a
              href={`tel:${contact.phonePrimary.replace(/\s+/g, '')}`}
              className="inline-flex items-center gap-1.5 hover:text-amber-200 transition-colors tabular-nums whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span dir="ltr">{contact.phonePrimary}</span>
            </a>
            <span className="hidden sm:inline text-white/30" aria-hidden="true">|</span>
            <a
              href={`tel:${contact.phoneSecondary.replace(/\s+/g, '')}`}
              className="hidden sm:inline-flex items-center gap-1.5 hover:text-amber-200 transition-colors tabular-nums whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span dir="ltr">{contact.phoneSecondary}</span>
            </a>
            <span className="hidden md:inline text-white/30" aria-hidden="true">|</span>
            <a
              href={`mailto:${contact.email}`}
              className="hidden md:inline-flex items-center gap-1.5 hover:text-amber-200 transition-colors whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span>{contact.email}</span>
            </a>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 ms-auto">
            <Link
              href="/contact"
              className="hidden lg:inline-flex items-center gap-1.5 text-white/90 hover:text-white transition-colors whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>{locale === 'ar' ? contact.addressAr : contact.addressEn}</span>
            </Link>

            {/* Bilingual Switcher matching approved reference */}
            <div
              role="group"
              aria-label="Language switcher"
              className="inline-flex items-center gap-1 bg-[#341270] p-0.5 rounded-lg border border-white/20"
            >
              <button
                type="button"
                onClick={() => setLocale('ar')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  locale === 'ar'
                    ? 'bg-white text-[#441A8D] shadow-xs'
                    : 'text-white/90 hover:text-white'
                }`}
              >
                عربي
              </button>
              <button
                type="button"
                onClick={() => setLocale('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  locale === 'en'
                    ? 'bg-white text-[#441A8D] shadow-xs'
                    : 'text-white/90 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. White Main Navigation Bar with Exact Promed Logo */}
      <div className="border-b border-slate-200/80 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-18 sm:h-20 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center shrink-0" aria-label="Promed Clinics Home">
            <Image
              src={PROMED_ASSETS.logoTight}
              alt="Promed Clinics — عيادات بروميد التخصصية"
              width={64}
              height={68}
              className="h-13 sm:h-15 w-auto object-contain"
              priority
              referrerPolicy="no-referrer"
            />
          </Link>

          <nav
            aria-label="Primary Navigation"
            className="hidden xl:flex items-center gap-1.5 text-sm font-semibold text-[#0F172A]"
          >
            {navItems.map((item) => {
              const active = isActive(item.href);
              if (item.hasDropdown && specialties.length > 0) {
                return (
                  <div
                    key={item.href}
                    className="relative"
                    onMouseEnter={() => setServicesOpen(true)}
                    onMouseLeave={() => setServicesOpen(false)}
                  >
                    <Link
                      href={item.href}
                      onClick={() => setServicesOpen(false)}
                      className={`inline-flex items-center gap-1 px-3 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#441A8D] text-white'
                          : 'text-[#0F172A] hover:text-[#441A8D] hover:bg-[#F4F1FA]'
                      }`}
                    >
                      <span>{item.label}</span>
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    </Link>

                    {servicesOpen && (
                      <div className="absolute top-full start-0 pt-1.5 z-50 w-72">
                        <div className="bg-white rounded-xl shadow-xl border border-[#DCD1EE] p-2">
                          {specialties.map((sp) => (
                            <Link
                              key={sp.id}
                              href={`/specialties/${sp.slug}`}
                              onClick={() => setServicesOpen(false)}
                              className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-[#F4F1FA] hover:text-[#441A8D] transition-colors"
                            >
                              {locale === 'ar' ? sp.name_ar : sp.name_en}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#441A8D] text-white'
                      : 'text-[#0F172A] hover:text-[#441A8D] hover:bg-[#F4F1FA]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/appointments"
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#650B96] hover:bg-[#441A8D] text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>{t.nav.bookAppointment}</span>
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="xl:hidden p-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="xl:hidden bg-white border-b border-slate-200 shadow-lg px-4 py-4 space-y-1.5">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`block px-3.5 py-2.5 rounded-lg text-sm font-semibold ${
                isActive(item.href)
                  ? 'bg-[#441A8D] text-white'
                  : 'text-slate-800 hover:bg-[#F4F1FA]'
              }`}
            >
              {item.label}
            </Link>
          ))}
          <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
            <Link
              href="/appointments"
              onClick={() => setMobileOpen(false)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#650B96] text-white text-sm font-semibold"
            >
              <Calendar className="w-4 h-4" />
              <span>{t.nav.bookAppointment}</span>
            </Link>
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/patient-portal"
                onClick={() => setMobileOpen(false)}
                className="text-center px-3 py-2 rounded-lg border border-[#DCD1EE] text-xs font-semibold text-[#441A8D]"
              >
                {t.nav.patientPortal}
              </Link>
              <Link
                href="/portal/login"
                onClick={() => setMobileOpen(false)}
                className="text-center px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
              >
                {t.nav.staffPortal}
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
