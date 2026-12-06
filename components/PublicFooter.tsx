'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Mail, MapPin, MessageCircle, Phone, ShieldCheck, UserRound } from 'lucide-react';
import { useI18n } from './AppProviders';
import { DirectionalChevron } from './InteractiveCard';
import { PROMED_ASSETS } from '@/lib/tokens';
import type { PublicContactSummary } from './PublicHeader';

export function PublicFooter({
  contact,
  whatsappNumber,
}: {
  contact: PublicContactSummary;
  whatsappNumber: string;
}) {
  const { locale, t } = useI18n();
  const cleanWa = whatsappNumber.replace(/\D/g, '') || '201025326395';

  return (
    <>
      <footer className="bg-[#0F172A] text-slate-200 pt-14 pb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 pb-10 border-b border-slate-800">
          {/* Brand Column */}
          <div className="space-y-4">
            <div className="inline-flex items-center gap-3 bg-white rounded-xl p-2.5">
              <Image
                src={PROMED_ASSETS.logoTight}
                alt="Promed Clinics Logo"
                width={52}
                height={55}
                className="h-12 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {locale === 'ar' ? t.brand.nameAr : t.brand.nameEn}
              </h3>
              <p className="text-sm text-slate-400 mt-1">{t.brand.tagline}</p>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">{t.footer.pendingConfirmNote}</p>
          </div>

          {/* Quick Links */}
          <div>
            <h4 className="text-sm font-bold text-white mb-4">{t.footer.quickLinks}</h4>
            <ul className="space-y-2.5 text-sm text-slate-300">
              <li>
                <Link href="/about" className="hover:text-white transition-colors">
                  {t.nav.about}
                </Link>
              </li>
              <li>
                <Link href="/specialties" className="hover:text-white transition-colors">
                  {t.nav.services}
                </Link>
              </li>
              <li>
                <Link href="/doctors" className="hover:text-white transition-colors">
                  {t.nav.doctors}
                </Link>
              </li>
              <li>
                <Link href="/appointments" className="hover:text-white transition-colors">
                  {t.nav.appointments}
                </Link>
              </li>
              <li>
                <Link href="/insurance" className="hover:text-white transition-colors">
                  {t.nav.insurance}
                </Link>
              </li>
              <li>
                <Link href="/articles" className="hover:text-white transition-colors">
                  {t.nav.healthTips}
                </Link>
              </li>
              <li>
                <Link href="/faq" className="hover:text-white transition-colors">
                  {t.nav.faq}
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact Details */}
          <div>
            <h4 className="text-sm font-bold text-white mb-4">{t.footer.contactInfo}</h4>
            <ul className="space-y-3 text-sm text-slate-300">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#206EB6] mt-0.5 shrink-0" />
                <span>{locale === 'ar' ? contact.addressAr : contact.addressEn}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#206EB6] shrink-0" />
                <a href={`tel:${contact.phonePrimary.replace(/\s+/g, '')}`} dir="ltr" className="hover:text-white tabular-nums">
                  {contact.phonePrimary}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#206EB6] shrink-0" />
                <a href={`tel:${contact.phoneSecondary.replace(/\s+/g, '')}`} dir="ltr" className="hover:text-white tabular-nums">
                  {contact.phoneSecondary}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#206EB6] shrink-0" />
                <a href={`mailto:${contact.email}`} className="hover:text-white">
                  {contact.email}
                </a>
              </li>
            </ul>
          </div>

          {/* Patient & Staff Portals + Legal */}
          <div className="space-y-4">
            <h4 className="text-sm font-bold text-white">{t.footer.patientInfo}</h4>
            <div className="space-y-2.5">
              <Link
                href="/patient-portal"
                className="group min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 hover:border-slate-500 active:scale-[0.99] text-sm font-medium text-white transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span className="inline-flex items-center gap-2">
                  <UserRound className="w-4 h-4 text-[#206EB6] shrink-0" />
                  <span>{t.nav.patientPortal}</span>
                </span>
                <DirectionalChevron locale={locale} className="w-4 h-4 text-slate-400 group-hover:text-white shrink-0" />
              </Link>
              <Link
                href="/portal/login"
                className="group min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-[#650B96] bg-[#441A8D] hover:bg-[#650B96] active:scale-[0.99] text-sm font-medium text-white transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{t.footer.staffAccess}</span>
                </span>
                <DirectionalChevron locale={locale} className="w-4 h-4 text-white/80 group-hover:text-white shrink-0" />
              </Link>
            </div>
            <div className="pt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-400">
              <Link href="/patient-info" className="hover:text-white">
                {t.footer.patientInfo}
              </Link>
              <Link href="/privacy" className="hover:text-white">
                {t.footer.privacy}
              </Link>
              <Link href="/terms" className="hover:text-white">
                {t.footer.terms}
              </Link>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <p>{t.footer.rights}</p>
          <p className="font-mono">Hurghada, Red Sea, Egypt</p>
        </div>
      </footer>

      {/* WhatsApp Contact Shortcut matching approved reference */}
      <a
        href={`https://wa.me/${cleanWa}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t.hurghadaBanner.whatsappTooltip}
        title={t.hurghadaBanner.whatsappTooltip}
        className="fixed bottom-5 end-5 z-40 w-13 h-13 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white shadow-lg flex items-center justify-center transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16A34A]"
      >
        <MessageCircle className="w-7 h-7" />
      </a>
    </>
  );
}
