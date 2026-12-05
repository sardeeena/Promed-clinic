'use client';

import React, { useEffect, useState } from 'react';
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
  UserRound,
} from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';
import { PROMED_ASSETS } from '@/lib/tokens';
import { formatCurrency } from '@/lib/domain/finance';

interface PortalPayload {
  patient: {
    id: number;
    patient_number: string;
    full_name: string;
    phone: string;
    email: string | null;
    nationality: string | null;
  };
  appointments: Array<{
    id: number;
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
    id: number;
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
    id: number;
    order_number: string;
    test_name: string;
    status: string;
    result_summary: string | null;
    reference_range: string | null;
    attachment_id: number | null;
  }>;
  invoices: Array<{
    id: number;
    invoice_number: string;
    currency: string;
    total_piastres: number;
    paid_piastres: number;
    status: string;
  }>;
  attachments: Array<{
    id: number;
    category: string;
    original_filename: string;
    created_at: string;
  }>;
}

export default function PatientPortalPage() {
  const { locale, setLocale } = useI18n();
  const { user, setSession, clearSession, authFetch } = useAuth();
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<PortalPayload | null>(null);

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
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || 'Login failed');
      } else if (body.user.role_code !== 'patient') {
        setErrorMsg(
          locale === 'ar'
            ? 'هذا الحساب تابع للطاقم الطبي. يرجى استخدام بوابة الإدارة.'
            : 'Staff accounts should sign in via the Staff Portal.'
        );
      } else {
        setSession(body.token, body.user);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register-patient', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, phone, email, password, preferredLanguage: locale }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || 'Registration failed');
      } else {
        setSession(body.token, body.user);
      }
    } finally {
      setLoading(false);
    }
  };

  const downloadAttachment = async (attachmentId: number, filename: string) => {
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
                onClick={clearSession}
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
        {!user || user.role_code !== 'patient' ? (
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
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F4F1FA] rounded-xl">
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    authTab === 'login' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {locale === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    authTab === 'register' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {locale === 'ar' ? 'تفعيل حساب مريض' : 'Activate Account'}
                </button>
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                  {errorMsg}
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
              ) : (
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
                    placeholder={locale === 'ar' ? 'رقم الهاتف المسجل بالعيادة' : 'Registered Phone Number'}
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
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-full bg-[#206EB6] hover:bg-[#195a96] text-white font-bold text-sm py-2.5 cursor-pointer"
                  >
                    {locale === 'ar' ? 'إنشاء وتفعيل الحساب' : 'Create Patient Account'}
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
                        {rx.items.map((it, idx) => (
                          <p key={idx} className="text-slate-700">
                            • {it.medication_name} — {it.dosage} ({it.frequency}, {it.duration})
                          </p>
                        ))}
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
                {data.attachments.map((att) => (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() => downloadAttachment(att.id, att.original_filename)}
                    className="w-full flex items-center justify-between rounded-xl border border-[#DCD1EE] px-3 py-2 text-xs font-semibold text-[#441A8D] hover:bg-[#F4F1FA] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5" />
                      <span>{att.original_filename}</span>
                    </span>
                    <Download className="w-3.5 h-3.5" />
                  </button>
                ))}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
