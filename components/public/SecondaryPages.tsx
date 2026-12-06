'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { BookOpen, ChevronDown, Clock, HelpCircle, Info, Mail, MapPin, Phone, Shield } from 'lucide-react';
import { useI18n } from '@/components/AppProviders';
import { PublicShell } from '@/components/PublicShell';
import { ClinicBackLink, DirectionalArrow, INTERACTIVE_CARD_CLASS } from '@/components/InteractiveCard';
import type { PublicClinicBundle } from '@/lib/public-data';

export function ContactView({ data }: { data: PublicClinicBundle }) {
  const { locale, t } = useI18n();
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', message: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch('/api/public/international-enquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientName: form.name,
        nationality: 'Resident / General',
        phoneWhatsapp: form.phone,
        email: form.email,
        preferredLanguage: locale,
        hasTravelInsurance: false,
        message: form.message,
      }),
    });
    setSent(true);
  };

  return (
    <PublicShell
      contact={data.contact}
      whatsappNumber={data.whatsappNumber}
      specialties={data.specialties}
    >
      <section className="py-12 bg-gradient-to-br from-[#FAF8FD] to-[#EDE7F7] border-b border-[#DCD1EE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-2">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#441A8D]">{t.nav.contact}</h1>
          <p className="text-base text-slate-700">
            {locale === 'ar' ? data.contact.addressAr : data.contact.addressEn}
          </p>
        </div>
      </section>

      <section className="py-12 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-[#DCD1EE] bg-[#FAF8FD] p-6 space-y-4">
              <h2 className="text-lg font-extrabold text-[#441A8D]">{t.footer.contactInfo}</h2>
              <div className="space-y-3 text-sm text-slate-700">
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-[#441A8D] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{locale === 'ar' ? 'العنوان' : 'Location & Directions'}</p>
                    <p>{locale === 'ar' ? data.contact.addressAr : data.contact.addressEn}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      {locale === 'ar'
                        ? 'يقع الفرع على شارع النصر الرئيسي في الغردقة، البحر الأحمر.'
                        : 'Located on El-Nasr Street, Hurghada, Red Sea Governorate, Egypt.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Phone className="w-5 h-5 text-[#441A8D] shrink-0 mt-0.5" />
                  <div className="tabular-nums">
                    <p className="font-bold">{locale === 'ar' ? 'الهاتف' : 'Telephone'}</p>
                    <p dir="ltr">{data.contact.phonePrimary}</p>
                    <p dir="ltr">{data.contact.phoneSecondary}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Mail className="w-5 h-5 text-[#441A8D] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{locale === 'ar' ? 'البريد الإلكتروني' : 'Email'}</p>
                    <p>{data.contact.email}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-[#441A8D] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{locale === 'ar' ? 'ساعات العمل' : 'Working Hours'}</p>
                    <p>{locale === 'ar' ? data.workingHoursAr : data.workingHoursEn}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-lg font-extrabold text-[#0F172A]">
              {locale === 'ar' ? 'أرسل رسالة إلى الاستقبال' : 'Send a Message to Clinic Reception'}
            </h2>
            {sent ? (
              <p className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm font-semibold text-emerald-800">
                {locale === 'ar'
                  ? 'تم استلام رسالتك وسيتم الرد عليك قريباً.'
                  : 'Your message has been logged for our clinic coordination team.'}
              </p>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    placeholder={locale === 'ar' ? 'الاسم' : 'Full Name'}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    required
                    type="tel"
                    placeholder={locale === 'ar' ? 'رقم الهاتف' : 'Phone Number'}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <input
                  required
                  type="email"
                  placeholder={locale === 'ar' ? 'البريد الإلكتروني' : 'Email Address'}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <textarea
                  required
                  rows={4}
                  placeholder={locale === 'ar' ? 'رسالتك...' : 'How can we assist you?'}
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-full bg-[#650B96] hover:bg-[#441A8D] text-white font-bold text-sm px-6 py-3 transition-colors cursor-pointer"
                >
                  {t.common.submit}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}

export function ArticlesView({ data, selectedSlug }: { data: PublicClinicBundle; selectedSlug?: string }) {
  const { locale, t } = useI18n();
  const activeArticle = selectedSlug
    ? data.articles.find((a) => a.slug === selectedSlug) ?? null
    : null;

  return (
    <PublicShell
      contact={data.contact}
      whatsappNumber={data.whatsappNumber}
      specialties={data.specialties}
    >
      <section className="py-12 bg-gradient-to-br from-[#FAF8FD] to-[#EDE7F7] border-b border-[#DCD1EE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-2">
          <p className="text-sm font-bold text-[#206EB6] inline-flex items-center gap-1.5">
            <BookOpen className="w-4 h-4" />
            <span>{t.nav.healthTips}</span>
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#441A8D]">
            {locale === 'ar' ? 'المقالات الطبية والتوعية الصحية' : 'Medical Articles & Health Education'}
          </h1>
        </div>
      </section>

      <section className="py-12 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
          {activeArticle ? (
            <article className="rounded-3xl border border-[#DCD1EE] p-6 sm:p-8 space-y-4 bg-white shadow-xs">
              <ClinicBackLink
                href="/articles"
                locale={locale}
                label={locale === 'ar' ? 'جميع المقالات' : 'All Articles'}
              />
              <h2 className="text-2xl font-extrabold text-[#0F172A]">
                {locale === 'ar' ? activeArticle.title_ar : activeArticle.title_en}
              </h2>
              <p className="text-base text-slate-700 leading-relaxed">
                {locale === 'ar' ? activeArticle.content_ar : activeArticle.content_en}
              </p>
            </article>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {data.articles.map((art) => (
                <Link
                  key={art.id}
                  href={`/articles?slug=${art.slug}`}
                  className={`group ${INTERACTIVE_CARD_CLASS} p-6 flex flex-col justify-between gap-4`}
                >
                  <div className="space-y-2.5">
                    <p className="text-xs font-bold text-[#206EB6]">
                      {(locale === 'ar' ? art.specialty_name_ar : art.specialty_name_en) || t.nav.healthTips}
                    </p>
                    <h2 className="text-lg font-extrabold text-[#0F172A] group-hover:text-[#441A8D] transition-colors">
                      {locale === 'ar' ? art.title_ar : art.title_en}
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {locale === 'ar' ? art.summary_ar : art.summary_en}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#441A8D] group-hover:text-[#650B96]">
                    <span>{locale === 'ar' ? 'اقرأ المقال كاملاً' : 'Read full article'}</span>
                    <DirectionalArrow
                      locale={locale}
                      className="w-4 h-4 shrink-0 transition-transform duration-200 motion-safe:group-hover:translate-x-1 rtl:motion-safe:group-hover:-translate-x-1"
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </PublicShell>
  );
}

export function FaqView({ data }: { data: PublicClinicBundle }) {
  const { locale, t } = useI18n();
  const [openId, setOpenId] = useState<string | null>(data.faqs[0]?.id ?? null);

  return (
    <PublicShell
      contact={data.contact}
      whatsappNumber={data.whatsappNumber}
      specialties={data.specialties}
    >
      <section className="py-12 bg-gradient-to-br from-[#FAF8FD] to-[#EDE7F7] border-b border-[#DCD1EE]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-2">
          <p className="text-sm font-bold text-[#206EB6] inline-flex items-center gap-1.5">
            <HelpCircle className="w-4 h-4" />
            <span>{t.nav.faq}</span>
          </p>
          <h1 className="text-3xl font-extrabold text-[#441A8D]">{t.nav.faq}</h1>
        </div>
      </section>

      <section className="py-12 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-3">
          {data.faqs.map((faq) => {
            const isOpen = openId === faq.id;
            return (
              <div key={faq.id} className="rounded-2xl border border-[#DCD1EE] overflow-hidden transition-colors hover:border-[#441A8D]">
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : faq.id)}
                  aria-expanded={isOpen}
                  className="w-full min-h-[52px] px-5 py-4 flex items-center justify-between gap-4 text-start font-bold text-[#0F172A] bg-[#FAF8FD] hover:bg-[#F4F1FA] active:bg-[#EDE7F7] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#441A8D]"
                >
                  <span>{locale === 'ar' ? faq.question_ar : faq.question_en}</span>
                  <ChevronDown className={`w-4 h-4 shrink-0 text-[#441A8D] transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-5 py-4 text-sm text-slate-700 leading-relaxed bg-white">
                    {locale === 'ar' ? faq.answer_ar : faq.answer_en}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </PublicShell>
  );
}

export function LegalOrPatientInfoView({
  data,
  kind,
}: {
  data: PublicClinicBundle;
  kind: 'patient-info' | 'privacy' | 'terms';
}) {
  const { locale } = useI18n();
  const titles = {
    'patient-info': locale === 'ar' ? 'معلومات وإرشادات المرضى' : 'Patient Information & Preparation',
    privacy: locale === 'ar' ? 'سياسة الخصوصية وحماية البيانات الصحية' : 'Privacy & Health Data Protection Policy',
    terms: locale === 'ar' ? 'الشروط والأحكام وسياسة المواعيد' : 'Terms, Conditions & Appointment Policy',
  };

  return (
    <PublicShell
      contact={data.contact}
      whatsappNumber={data.whatsappNumber}
      specialties={data.specialties}
    >
      <section className="py-12 bg-gradient-to-br from-[#FAF8FD] to-[#EDE7F7] border-b border-[#DCD1EE]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex items-center gap-3">
          {kind === 'privacy' ? (
            <Shield className="w-6 h-6 text-[#441A8D]" />
          ) : (
            <Info className="w-6 h-6 text-[#441A8D]" />
          )}
          <h1 className="text-3xl font-extrabold text-[#441A8D]">{titles[kind]}</h1>
        </div>
      </section>
      <section className="py-12 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-5 text-sm sm:text-base text-slate-700 leading-relaxed">
          {kind === 'patient-info' && (
            <>
              <p>
                {locale === 'ar'
                  ? 'يرجى الحضور قبل الموعد بـ 15 دقيقة مع إحضار بطاقة الهوية أو جواز السفر، وقائمة الأدوية الحالية، وأي تقارير أو تحاليل طبية سابقة.'
                  : 'Please arrive 15 minutes before your scheduled appointment with your national ID or passport, current medication list, and any recent laboratory or medical reports.'}
              </p>
              <p>
                {locale === 'ar'
                  ? 'للمرضى الدوليين: يرجى إحضار وثيقة التأمين الطبي أو خطاب الضمان المالي (GOP) للتنسيق مع مكتب المرضى الدوليين.'
                  : 'International patients: Please bring your travel or international health insurance card/policy and any pre-authorisation or Guarantee of Payment (GOP) reference.'}
              </p>
            </>
          )}
          {kind === 'privacy' && (
            <>
              <p>
                {locale === 'ar'
                  ? 'تلتزم عيادات بروميد التخصصية بحماية خصوصية السجلات الطبية والبيانات الشخصية للمرضى وعدم إتاحتها إلا للطاقم الطبي والموظفين المصرح لهم وفق الصلاحيات المعتمدة.'
                  : 'Promed Clinics protects personal and clinical health information under strict role-based access control. Medical attachments and consultation notes are stored privately and never published publicly.'}
              </p>
              <p>
                {locale === 'ar'
                  ? 'يتم تسجيل كافة عمليات الدخول أو الاطلاع على الملفات الطبية في سجل تدقيق إلكتروني غير قابل للتعديل.'
                  : 'Access to clinical records and private documents is recorded in an immutable clinic audit log.'}
              </p>
            </>
          )}
          {kind === 'terms' && (
            <>
              <p>
                {locale === 'ar'
                  ? 'يخضع حجز المواعيد وإعادة جدولتها أو إلغاؤها لسياسة إشعار العيادة المعتمدة (12 ساعة مسبقاً عبر المنصة الإلكترونية). في حالات الطوارئ الطبية الحرجة يرجى التوجه لأقرب قسم طوارئ مستشفى فوراً.'
                  : 'Online appointment rescheduling and cancellation require at least 12 hours notice. This platform facilitates outpatient scheduling and clinic coordination and does not replace emergency medical care.'}
              </p>
            </>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
