'use client';

import React, { useState } from 'react';
import { CheckCircle2, FileText, Globe, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useI18n } from '@/components/AppProviders';
import { PublicShell } from '@/components/PublicShell';
import type { PublicClinicBundle } from '@/lib/public-data';

export function InsurancePublicView({ data }: { data: PublicClinicBundle }) {
  const { locale, t } = useI18n();
  const [form, setForm] = useState({
    patientName: '',
    nationality: '',
    phoneWhatsapp: '',
    email: '',
    specialtyInterest: '',
    hasTravelInsurance: true,
    insurerName: '',
    policyNumber: '',
    requestedDates: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [refCode, setRefCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/international-enquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, preferredLanguage: locale === 'ar' ? 'ar' : 'en' }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || 'Could not submit enquiry');
      } else {
        setRefCode(body.referenceCode);
      }
    } catch {
      setErrorMsg('Network error submitting enquiry');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicShell
      contact={data.contact}
      whatsappNumber={data.whatsappNumber}
      specialties={data.specialties}
    >
      <section className="py-12 bg-gradient-to-br from-[#FAF8FD] to-[#EDE7F7] border-b border-[#DCD1EE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-3">
          <p className="text-sm font-bold text-[#206EB6] inline-flex items-center gap-2">
            <Globe className="w-4 h-4" />
            <span>{t.internationalSection.kicker}</span>
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#441A8D] text-balance">
            {t.internationalSection.title}
          </h1>
          <p className="text-base text-slate-700 max-w-3xl leading-relaxed">
            {t.internationalSection.description}
          </p>
        </div>
      </section>

      <section className="py-12 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Guidance & Approved Providers List */}
          <div className="lg:col-span-6 space-y-6">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <p className="text-sm text-amber-900 leading-relaxed">{t.internationalSection.disclaimer}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[#ECE6F6] bg-[#FAF8FD] p-5 space-y-2">
                <ShieldCheck className="w-5 h-5 text-[#441A8D]" />
                <h2 className="font-bold text-slate-900">{t.internationalSection.directBillingTitle}</h2>
                <p className="text-sm text-slate-600">{t.internationalSection.directBillingDesc}</p>
              </div>
              <div className="rounded-2xl border border-[#ECE6F6] bg-[#FAF8FD] p-5 space-y-2">
                <FileText className="w-5 h-5 text-[#206EB6]" />
                <h2 className="font-bold text-slate-900">{t.internationalSection.reimbursementTitle}</h2>
                <p className="text-sm text-slate-600">{t.internationalSection.reimbursementDesc}</p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#DCD1EE] bg-[#FAF8FD] p-5 space-y-3">
              <h2 className="font-bold text-[#441A8D]">{t.internationalSection.requiredDocsTitle}</h2>
              <ul className="space-y-2 text-sm text-slate-700">
                {t.internationalSection.requiredDocs.map((doc) => (
                  <li key={doc} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#206EB6] mt-0.5 shrink-0" />
                    <span>{doc}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 p-5 space-y-2">
              <h2 className="font-bold text-slate-900">
                {locale === 'ar'
                  ? 'شركات التأمين المعتمدة حالياً للفوترة المباشرة'
                  : 'Verified Direct-Billing Insurance Networks'}
              </h2>
              {data.approvedInsurers.length === 0 ? (
                <p className="text-sm text-slate-600">
                  {locale === 'ar'
                    ? 'لم يتم نشر تعاقدات فوترة مباشرة بعد. يرجى إرسال بيانات وثيقتك عبر النموذج للتحقق المسبق وتجهيز مستندات الاسترداد.'
                    : 'No direct-billing insurer networks are currently listed publicly pending signed contract verification. Submit your policy details using the form for eligibility coordination and reimbursement documentation.'}
                </p>
              ) : (
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {data.approvedInsurers.map((ins) => (
                    <li key={ins.id} className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>{ins.name}</span>
                      {ins.tpa_administrator && (
                        <span className="text-xs text-slate-500">({ins.tpa_administrator})</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Right International Patient Enquiry Form */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-[#DCD1EE] shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-[#441A8D] to-[#206EB6] px-6 py-4 text-white">
              <h2 className="text-lg font-bold">
                {locale === 'ar'
                  ? 'نموذج تنسيق المرضى الدوليين والتأمين'
                  : 'International Patient & Insurance Coordination Form'}
              </h2>
            </div>

            <div className="p-6">
              {refCode ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-5 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-emerald-800">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>
                      {locale === 'ar'
                        ? 'تم استلام طلبك بنجاح وسيقوم منسق المرضى الدوليين بالتواصل معك'
                        : 'Enquiry received by our International Patient Desk'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">
                    {locale === 'ar' ? 'رقم المرجع:' : 'Reference:'}{' '}
                    <span className="font-mono font-bold text-[#441A8D]">{refCode}</span>
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder={locale === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                      value={form.patientName}
                      onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                      className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                    />
                    <input
                      type="text"
                      required
                      placeholder={locale === 'ar' ? 'الجنسية' : 'Nationality'}
                      value={form.nationality}
                      onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                      className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="tel"
                      required
                      placeholder={locale === 'ar' ? 'رقم الهاتف / واتساب' : 'Phone / WhatsApp (+country code)'}
                      value={form.phoneWhatsapp}
                      onChange={(e) => setForm({ ...form, phoneWhatsapp: e.target.value })}
                      className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                    />
                    <input
                      type="email"
                      required
                      placeholder={locale === 'ar' ? 'البريد الإلكتروني' : 'Email Address'}
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={form.specialtyInterest}
                      onChange={(e) => setForm({ ...form, specialtyInterest: e.target.value })}
                      className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white"
                    >
                      <option value="">
                        {locale === 'ar' ? 'التخصص المطلوب (اختياري)' : 'Specialty Needed (Optional)'}
                      </option>
                      {data.specialties.map((s) => (
                        <option key={s.id} value={s.name_en}>
                          {locale === 'ar' ? s.name_ar : s.name_en}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder={locale === 'ar' ? 'التاريخ المفضل للزيارة' : 'Preferred Visit Dates'}
                      value={form.requestedDates}
                      onChange={(e) => setForm({ ...form, requestedDates: e.target.value })}
                      className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <label className="flex items-center gap-2.5 min-h-[44px] rounded-xl border border-[#DCD1EE] bg-[#FAF8FD] hover:border-[#441A8D] px-3.5 py-2.5 text-sm font-medium text-slate-800 cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={form.hasTravelInsurance}
                      onChange={(e) => setForm({ ...form, hasTravelInsurance: e.target.checked })}
                      className="rounded border-slate-300 accent-[#441A8D] w-4 h-4 shrink-0"
                    />
                    <span>
                      {locale === 'ar'
                        ? 'لدي تأمين طبي دولي أو تأمين سفر'
                        : 'I have travel or international health insurance'}
                    </span>
                  </label>

                  {form.hasTravelInsurance && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        placeholder={locale === 'ar' ? 'اسم شركة التأمين' : 'Insurance Company Name'}
                        value={form.insurerName}
                        onChange={(e) => setForm({ ...form, insurerName: e.target.value })}
                        className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                      />
                      <input
                        type="text"
                        placeholder={locale === 'ar' ? 'رقم البوليصة / العضوية' : 'Policy / Member Number'}
                        value={form.policyNumber}
                        onChange={(e) => setForm({ ...form, policyNumber: e.target.value })}
                        className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  )}

                  <textarea
                    required
                    rows={4}
                    placeholder={
                      locale === 'ar'
                        ? 'اكتب تفاصيل الحالة أو الاستفسار الطبي والتأميني...'
                        : 'Describe your medical need, symptoms, or insurance assistance request...'
                    }
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />

                  {errorMsg && (
                    <p role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                      {errorMsg}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-full bg-[#650B96] hover:bg-[#441A8D] disabled:opacity-60 text-white font-bold text-sm py-3 px-6 transition-colors cursor-pointer"
                  >
                    {submitting ? t.common.loading : t.internationalSection.ctaEnquiry}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
