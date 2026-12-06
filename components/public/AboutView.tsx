'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Building2, CheckCircle2, Globe, HeartHandshake, ShieldCheck } from 'lucide-react';
import { useI18n } from '@/components/AppProviders';
import { PublicShell } from '@/components/PublicShell';
import { DirectionalChevron, INTERACTIVE_CARD_CLASS } from '@/components/InteractiveCard';
import { PROMED_ASSETS } from '@/lib/tokens';
import type { PublicClinicBundle } from '@/lib/public-data';

export function AboutView({ data }: { data: PublicClinicBundle }) {
  const { locale, t } = useI18n();

  const values =
    locale === 'ar'
      ? [
          {
            title: 'رعاية متمحورة حول المريض',
            desc: 'الاستماع الواعي للمريض وتوضيح خطوات الفحص والعلاج بلغة واضحة ومفهومة.',
          },
          {
            title: 'شفافية طبية ومعلومات موثقة',
            desc: 'تقديم خدمات وتخصصات معتمدة دون وعود مبالغ فيها أو ادعاءات غير موثقة.',
          },
          {
            title: 'خصوصية وأمان السجلات',
            desc: 'حماية بيانات المرضى والوثائق الطبية وفق ضوابط وصول صارمة لكل دور وظيفي.',
          },
        ]
      : [
          {
            title: 'Patient-Centered Outpatient Care',
            desc: 'Clear communication, respectful clinical consultation, and structured follow-up for every visitor.',
          },
          {
            title: 'Clinical Transparency & Integrity',
            desc: 'Accurate representation of clinic specialties, configurable tariffs, and verified practitioner profiles.',
          },
          {
            title: 'Strict Health Data Privacy',
            desc: 'Role-based medical records protection and private clinical document storage.',
          },
        ];

  return (
    <PublicShell
      contact={data.contact}
      whatsappNumber={data.whatsappNumber}
      specialties={data.specialties}
    >
      <section className="bg-gradient-to-br from-[#FAF8FD] to-[#EDE7F7] py-12 sm:py-16 border-b border-[#DCD1EE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="text-sm font-bold text-[#650B96]">{t.nav.about}</p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#441A8D] text-balance">
              {locale === 'ar' ? 'عيادات بروميد التخصصية — الغردقة' : 'About Promed Clinics — Hurghada'}
            </h1>
            <p className="text-base text-slate-700 leading-relaxed">
              {locale === 'ar'
                ? 'مركز عيادات خارجية تخصصية في شارع النصر بالغردقة، البحر الأحمر، يجمع بين التخصصات الطبية الأساسية ومعمل التحاليل الطبية تحت سقف واحد، مع مكتب مخصص لتنسيق خدمات المرضى المحليين والزائرين الدوليين باللغتين العربية والإنجليزية.'
                : 'A multi-specialty outpatient clinic center located on El-Nasr Street in Hurghada, Red Sea, Egypt—bringing together core outpatient clinics and on-site laboratory coordination with dedicated Arabic and English support for local residents and international visitors.'}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/appointments"
                className="px-6 py-3 rounded-full bg-[#650B96] hover:bg-[#441A8D] text-white text-sm font-bold transition-colors"
              >
                {t.nav.bookAppointment}
              </Link>
              <Link
                href="/specialties"
                className="px-6 py-3 rounded-full border-2 border-[#441A8D] text-[#441A8D] hover:bg-[#441A8D] hover:text-white text-sm font-bold transition-colors"
              >
                {t.nav.services}
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-3xl overflow-hidden shadow-lg border border-white aspect-[4/3]">
              <Image
                src={PROMED_ASSETS.buildingExterior}
                alt="Promed Clinics Hurghada exterior entrance"
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="py-14 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {values.map((v, i) => {
              const Icons = [HeartHandshake, ShieldCheck, Globe];
              const Icon = Icons[i];
              return (
                <div key={v.title} className="rounded-2xl border border-[#ECE6F6] bg-[#FAF8FD] p-6 space-y-3">
                  <div className="w-11 h-11 rounded-xl bg-[#441A8D] text-white flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h2 className="text-lg font-bold text-[#0F172A]">{v.title}</h2>
                  <p className="text-sm text-slate-600 leading-relaxed">{v.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="rounded-3xl border border-slate-200 p-6 sm:p-8 bg-slate-50 grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-sm font-bold text-[#206EB6]">
                <Building2 className="w-4 h-4" />
                <span>{locale === 'ar' ? 'العيادات والخدمات المتوفرة' : 'Available Clinics & Facilities'}</span>
              </div>
              <h2 className="text-2xl font-extrabold text-[#0F172A]">
                {locale === 'ar' ? 'تخصصات مصممة لاحتياجات الأسرة والزائرين' : 'Outpatient Clinics Configured for Families & Travelers'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {locale === 'ar'
                  ? 'تُدار قائمة التخصصات والخدمات وساعات العمل مركزياً عبر إدارة العيادة لضمان دقة المواعيد والمعلومات المنشورة.'
                  : 'Specialties, clinical services, tariffs, and operating hours are centrally maintained by Promed Clinics administration to ensure accuracy.'}
              </p>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {data.specialties.map((sp) => (
                <li key={sp.id}>
                  <Link
                    href={`/specialties/${sp.slug}`}
                    className={`group ${INTERACTIVE_CARD_CLASS} flex items-center justify-between gap-2.5 px-3.5 py-3 min-h-[48px] text-sm font-semibold text-slate-800 hover:text-[#441A8D]`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-[#650B96] shrink-0" />
                      <span className="truncate">{locale === 'ar' ? sp.name_ar : sp.name_en}</span>
                    </span>
                    <DirectionalChevron locale={locale} className="w-4 h-4 text-[#441A8D] shrink-0 transition-transform duration-200 motion-safe:group-hover:translate-x-0.5 rtl:motion-safe:group-hover:-translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
