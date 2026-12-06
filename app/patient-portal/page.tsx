'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Calendar,
  Download,
  FileText,
  FlaskConical,
  LogOut,
  Pill,
  Receipt,
  Upload,
  UserRound,
} from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { hasSupabasePublicConfig } from '@/lib/supabase/config';
import { PROMED_ASSETS } from '@/lib/tokens';
import { formatCurrency } from '@/lib/domain/finance';
import { INTERACTIVE_ITEM_CLASS } from '@/components/InteractiveCard';

interface PortalPayload {
  patient: {
    id: string;
    patient_number: string;
    full_name: string;
    phone: string;
    email: string | null;
    nationality: string | null;
  };
  appointments: Array<{
    id: string;
    reference_code: string;
    appointment_date: string;
    start_time: string;
    status: string;
    doctor_en: string;
    doctor_ar: string;
    specialty_en: string;
    specialty_ar: string;
  }>;
  prescriptions: Array<{
    id: string;
    prescription_number: string;
    issued_at: string;
    doctor_en: string;
    doctor_ar: string;
    items: Array<{
      medication_name: string;
      dosage: string;
      frequency: string;
      duration: string;
    }>;
  }>;
  labResults: Array<{
    id: string;
    order_number: string;
    test_name: string;
    status: string;
    result_summary: string | null;
    reference_range: string | null;
    attachment_id: string | null;
  }>;
  invoices: Array<{
    id: string;
    invoice_number: string;
    currency: string;
    total_piastres: number;
    paid_piastres: number;
    status: string;
  }>;
  attachments: Array<{
    id: string;
    category: string;
    original_filename: string;
    created_at: string;
  }>;
}

export default function PatientPortalPage() {
  const { locale, setLocale } = useI18n();
  const { user, authLoading, setSession, clearSession, authFetch } = useAuth();
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [portalTermsAccepted, setPortalTermsAccepted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<PortalPayload | null>(null);
  const [uploadCategory, setUploadCategory] = useState<'insurance_card' | 'passport_id' | 'clinical_report' | 'lab_result' | 'other'>('insurance_card');
  const [uploading, setUploading] = useState(false);

  const loadPortalData = useCallback(async () => {
    if (user?.role_code !== 'patient') return;
    const res = await authFetch('/api/patient-portal');
    if (res.ok) {
      setData(await res.json());
    }
  }, [user, authFetch]);

  useEffect(() => {
    if (user?.role_code !== 'patient') return;
    let active = true;
    authFetch('/api/patient-portal')
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (active && payload) setData(payload);
      });
    return () => {
      active = false;
    };
  }, [user, authFetch]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || 'Login failed');
      } else if (body.user?.role_code !== 'patient') {
        setErrorMsg(
          locale === 'ar'
            ? 'هذا الحساب تابع للطاقم الطبي. يرجى استخدام بوابة الإدارة.'
            : 'Staff accounts should sign in via the Staff Portal.'
        );
      } else {
        setSession(body.user);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register-patient', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, phone, email, password, preferredLanguage: locale, portalTermsAccepted }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || 'Registration failed');
      } else if (body.user) {
        setSession(body.user);
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!hasSupabasePublicConfig()) {
      setErrorMsg(locale === 'ar' ? 'خدمة استعادة كلمة المرور غير مفعلة بعد.' : 'Supabase Auth is not configured yet.');
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/api/auth/callback?next=/patient-portal`,
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setInfoMsg(
          locale === 'ar'
            ? 'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك إذا كان مسجلاً.'
            : 'If this email is registered, a password reset link has been sent.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const downloadAttachment = async (attachmentId: string, filename: string) => {
    const res = await authFetch(`/api/attachments/${attachmentId}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !data) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('patientId', data.patient.id);
      fd.append('category', uploadCategory);
      const res = await authFetch('/api/attachments', {
        method: 'POST',
        body: fd,
      });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setErrorMsg(b.error || 'Upload failed');
      } else {
        await loadPortalData();
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8FD] text-[#0F172A]">
      <header className="bg-white border-b border-[#DCD1EE] px-4 sm:px-6 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3">
            <Image
              src={PROMED_ASSETS.logoTight}
              alt="Promed Clinics"
              width={44}
              height={46}
              className="h-10 w-auto object-contain"
              referrerPolicy="no-referrer"
            />
            <span className="font-extrabold text-[#441A8D] text-sm sm:text-base">
              {locale === 'ar' ? 'بوابة المريض — عيادات بروميد' : 'Promed Patient Portal'}
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
              className="px-3 py-1.5 rounded-lg border border-[#DCD1EE] text-xs font-bold text-[#441A8D] cursor-pointer"
            >
              {locale === 'ar' ? 'EN' : 'عربي'}
            </button>
            <Link
              href="/"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-[#441A8D]"
            >
              {locale === 'ar' ? 'الموقع الرئيسي' : 'Public Site'}
            </Link>
            {user && (
              <button
                type="button"
                onClick={() => void clearSession()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{locale === 'ar' ? 'خروج' : 'Sign Out'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        {authLoading ? (
          <p className="text-center py-12 text-sm text-slate-600">Checking session...</p>
        ) : !user || user.role_code !== 'patient' ? (
          <div className="max-w-md mx-auto bg-white rounded-3xl border border-[#DCD1EE] shadow-sm overflow-hidden">
            <div className="bg-[#441A8D] text-white p-5">
              <h1 className="text-lg font-bold">
                {locale === 'ar' ? 'حساب المريض الإلكتروني' : 'Patient Portal Access'}
              </h1>
              <p className="text-xs text-white/80 mt-1">
                {locale === 'ar'
                  ? 'اطلع على مواعيدك والوصفات الطبية ونتائج التحاليل المصرح بها بأمان.'
                  : 'Securely view your own appointments, prescriptions, lab reports, and invoices.'}
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#F4F1FA] rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setErrorMsg(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    authTab === 'login' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {locale === 'ar' ? 'دخول' : 'Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setErrorMsg(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    authTab === 'register' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {locale === 'ar' ? 'تفعيل حساب' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('reset');
                    setErrorMsg(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    authTab === 'reset' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {locale === 'ar' ? 'استعادة' : 'Reset'}
                </button>
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                  {errorMsg}
                </p>
              )}
              {infoMsg && (
                <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                  {infoMsg}
                </p>
              )}

              {authTab === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-3">
                  <input
                    type="email"
                    required
                    placeholder={locale === 'ar' ? 'البريد الإلكتروني' : 'Email'}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="password"
                    required
                    placeholder={locale === 'ar' ? 'كلمة المرور' : 'Password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-full bg-[#650B96] hover:bg-[#441A8D] text-white font-bold text-sm py-2.5 cursor-pointer"
                  >
                    {locale === 'ar' ? 'دخول' : 'Sign In'}
                  </button>
                </form>
              ) : authTab === 'register' ? (
                <form onSubmit={handleRegister} className="space-y-3">
                  <input
                    type="text"
                    required
                    placeholder={locale === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="tel"
                    required
                    placeholder={locale === 'ar' ? 'رقم الهاتف' : 'Phone Number'}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="email"
                    required
                    placeholder={locale === 'ar' ? 'البريد الإلكتروني' : 'Email'}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder={locale === 'ar' ? 'كلمة مرور جديدة (8 أحرف فأكثر)' : 'Password (min 8 chars)'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <label className="flex items-start gap-2 text-xs leading-5 text-slate-600">
                    <input
                      type="checkbox"
                      required
                      checked={portalTermsAccepted}
                      onChange={(e) => setPortalTermsAccepted(e.target.checked)}
                      className="mt-1"
                    />
                    <span>
                      {locale === 'ar' ? 'أوافق على شروط بوابة المريض وسياسة الخصوصية.' : 'I agree to the Patient Portal Terms and Privacy Policy.'}{' '}
                      <Link href="/terms" className="font-semibold text-[#441A8D] underline">{locale === 'ar' ? 'الشروط' : 'Terms'}</Link>{' · '}
                      <Link href="/privacy" className="font-semibold text-[#441A8D] underline">{locale === 'ar' ? 'الخصوصية' : 'Privacy'}</Link>
                    </span>
                  </label>
                  <p className="text-xs text-slate-500">
                    {locale === 'ar'
                      ? 'إنشاء الحساب لا يربطه تلقائياً بسجل طبي سابق. يرجى التواصل مع الاستقبال للتحقق من الهوية وربط السجلات عند الحاجة.'
                      : 'Creating an account does not automatically link it to an existing clinic record. Contact reception to verify your identity and link records if needed.'}
                  </p>
                  <button
                    type="submit"
                    disabled={loading || !portalTermsAccepted}
                    className="w-full rounded-full bg-[#206EB6] hover:bg-[#195a96] text-white font-bold text-sm py-2.5 cursor-pointer"
                  >
                    {locale === 'ar' ? 'إنشاء وتفعيل الحساب' : 'Create Patient Account'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handlePasswordReset} className="space-y-3">
                  <input
                    type="email"
                    required
                    placeholder={locale === 'ar' ? 'البريد الإلكتروني المسجل' : 'Registered Email'}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-full bg-[#441A8D] hover:bg-[#650B96] text-white font-bold text-sm py-2.5 cursor-pointer"
                  >
                    {locale === 'ar' ? 'إرسال رابط استعادة كلمة المرور' : 'Send Reset Link'}
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : !data ? (
          <p className="text-center py-12 text-sm text-slate-600">Loading patient records...</p>
        ) : (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-[#DCD1EE] p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#F4F1FA] text-[#441A8D] flex items-center justify-center">
                  <UserRound className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="text-lg font-extrabold text-[#0F172A]">{data.patient.full_name}</h1>
                  <p className="text-xs font-mono text-[#206EB6]">{data.patient.patient_number}</p>
                </div>
              </div>
              <Link
                href="/appointments"
                className="px-4 py-2 rounded-full bg-[#650B96] text-white text-xs font-bold"
              >
                {locale === 'ar' ? 'حجز موعد جديد' : 'Book New Appointment'}
              </Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="font-bold text-[#441A8D] flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  <span>{locale === 'ar' ? 'مواعيدي' : 'My Appointments'}</span>
                </h2>
                {data.appointments.length === 0 ? (
                  <p className="text-xs text-slate-500">No appointments yet.</p>
                ) : (
                  <div className="space-y-2">
                    {data.appointments.map((a) => (
                      <div key={a.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
                        <div className="flex justify-between font-bold">
                          <span className="font-mono text-[#441A8D]">{a.reference_code}</span>
                          <span className="uppercase">{a.status}</span>
                        </div>
                        <p>{locale === 'ar' ? a.specialty_ar : a.specialty_en}</p>
                        <p className="tabular-nums text-slate-500">
                          {a.appointment_date} · {a.start_time}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="font-bold text-[#441A8D] flex items-center gap-2">
                  <Pill className="w-4 h-4" />
                  <span>{locale === 'ar' ? 'الوصفات الطبية' : 'Issued Prescriptions'}</span>
                </h2>
                {data.prescriptions.length === 0 ? (
                  <p className="text-xs text-slate-500">No prescriptions issued.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.prescriptions.map((rx) => (
                      <div key={rx.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1.5">
                        <div className="flex justify-between font-bold">
                          <span className="font-mono">{rx.prescription_number}</span>
                          <span>{locale === 'ar' ? rx.doctor_ar : rx.doctor_en}</span>
                        </div>
                        <ul className="list-disc ps-4 space-y-0.5 text-slate-700">
                          {rx.items.map((it, idx) => (
                            <li key={idx}>
                              {it.medication_name} — {it.dosage} ({it.frequency}, {it.duration})
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="font-bold text-[#441A8D] flex items-center gap-2">
                  <FlaskConical className="w-4 h-4" />
                  <span>{locale === 'ar' ? 'نتائج التحاليل' : 'Laboratory Orders & Results'}</span>
                </h2>
                {data.labResults.length === 0 ? (
                  <p className="text-xs text-slate-500">No laboratory records.</p>
                ) : (
                  <div className="space-y-2">
                    {data.labResults.map((l) => (
                      <div key={l.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
                        <div className="flex justify-between font-bold">
                          <span>{l.test_name}</span>
                          <span className="uppercase">{l.status}</span>
                        </div>
                        {l.result_summary && <p className="text-slate-700">{l.result_summary}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="font-bold text-[#441A8D] flex items-center gap-2">
                  <Receipt className="w-4 h-4" />
                  <span>{locale === 'ar' ? 'الفواتير والمرفقات المصرح بها' : 'Invoices & Authorized Documents'}</span>
                </h2>
                {data.invoices.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2 tabular-nums">
                    <span className="font-mono font-bold">{inv.invoice_number}</span>
                    <span>
                      {formatCurrency(inv.total_piastres, inv.currency, locale)} ({inv.status})
                    </span>
                  </div>
                ))}

                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <select
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value as typeof uploadCategory)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs bg-white"
                  >
                    <option value="insurance_card">{locale === 'ar' ? 'بطاقة تأمين' : 'Insurance Card'}</option>
                    <option value="passport_id">{locale === 'ar' ? 'جواز سفر / هوية' : 'Passport / ID'}</option>
                    <option value="clinical_report">{locale === 'ar' ? 'تقرير طبي سابق' : 'Prior Medical Report'}</option>
                    <option value="lab_result">{locale === 'ar' ? 'نتيجة تحليل' : 'Lab Result'}</option>
                    <option value="other">{locale === 'ar' ? 'مستند آخر' : 'Other Document'}</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#206EB6] text-white text-xs font-bold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? '...' : locale === 'ar' ? 'رفع مستند' : 'Upload Document'}</span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      className="sr-only"
                      disabled={uploading}
                      onChange={handleSelfUpload}
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  {data.attachments.map((att) => (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => void downloadAttachment(att.id, att.original_filename)}
                      className={`group w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-[#441A8D] ${INTERACTIVE_ITEM_CLASS}`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 shrink-0" />
                        <span className="truncate">{att.original_filename}</span>
                      </span>
                      <Download className="w-4 h-4 shrink-0 transition-transform motion-safe:group-hover:translate-y-0.5" />
                    </button>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
