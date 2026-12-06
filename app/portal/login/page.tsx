'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Lock, MailCheck, ShieldCheck } from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { hasSupabasePublicConfig } from '@/lib/supabase/config';
import { PROMED_ASSETS } from '@/lib/tokens';
import { ClinicBackLink } from '@/components/InteractiveCard';

export default function PortalLoginPage() {
  const router = useRouter();
  const { locale, setLocale } = useI18n();
  const { user, authLoading, mfaChallengeRequired, setSession } = useAuth();

  const [statusPending, setStatusPending] = useState(true);
  const [statusConfigError, setStatusConfigError] = useState(false);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaRequiredFromStatus, setMfaRequiredFromStatus] = useState(false);
  const mfaRequired = mfaChallengeRequired || mfaRequiredFromStatus;
  const configPending = !hasSupabasePublicConfig() || statusConfigError;
  const checking = hasSupabasePublicConfig() && statusPending;
  const [forgotMode, setForgotMode] = useState(false);
  const [resetSentMsg, setResetSentMsg] = useState<string | null>(null);

  const [fullNameEn, setFullNameEn] = useState('');
  const [fullNameAr, setFullNameAr] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!authLoading && user && user.role_code !== 'patient') {
      router.replace('/portal');
      return;
    }

    if (!hasSupabasePublicConfig()) return;

    let active = true;
    fetch('/api/auth/status', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (r) => {
        if (r.status === 503) {
          if (active) setStatusConfigError(true);
          return;
        }
        const data = await r.json();
        if (!active) return;
        setNeedsBootstrap(Boolean(data.needsBootstrap));
        setMfaRequiredFromStatus(Boolean(data.mfaChallengeRequired));
        if (data.pendingEmail) setEmail(data.pendingEmail);
      })
      .catch(() => {
        if (active) setStatusConfigError(true);
      })
      .finally(() => {
        if (active) setStatusPending(false);
      });

    return () => {
      active = false;
    };
  }, [authLoading, user, router]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, fullNameEn, fullNameAr, password }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || 'Setup failed');
      } else {
        setSession(body.user);
        router.push('/portal');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          totpCode: totpCode || undefined,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        if (body.mfaRequired) setMfaRequiredFromStatus(true);
        setErrorMsg(body.error || 'Authentication failed');
      } else if (body.user?.role_code === 'patient') {
        setErrorMsg(
          locale === 'ar'
            ? 'هذا الحساب خاص ببوابة المرضى.'
            : 'Patient accounts sign in at the Patient Portal.'
        );
      } else if (body.user) {
        setMfaRequiredFromStatus(false);
        setSession(body.user);
        router.push('/portal');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResetSentMsg(null);
    if (!hasSupabasePublicConfig()) {
      setErrorMsg(locale === 'ar' ? 'إعدادات Supabase غير متصلة بعد.' : 'Supabase is not configured yet.');
      return;
    }
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/api/auth/callback?next=/portal`,
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setResetSentMsg(
          locale === 'ar'
            ? 'إذا كان البريد مسجلاً، فقد تم إرسال رابط استعادة كلمة المرور.'
            : 'If an account exists for that email, a password reset link has been sent.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#FAF8FD] via-[#F2ECF9] to-[#E6DCF5] flex flex-col justify-center px-4 py-10">
      <div className="max-w-md w-full mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <ClinicBackLink
            href="/"
            locale={locale}
            label={locale === 'ar' ? 'العودة لموقع العيادة' : 'Back to Public Website'}
            className="text-xs"
          />
          <button
            type="button"
            onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
            className="px-3 py-1 rounded-lg bg-white border border-[#DCD1EE] text-xs font-bold text-[#441A8D] cursor-pointer"
          >
            {locale === 'ar' ? 'EN' : 'عربي'}
          </button>
        </div>

        <div className="bg-white rounded-3xl shadow-xl border border-[#DCD1EE] overflow-hidden">
          <div className="bg-gradient-to-r from-[#441A8D] to-[#650B96] p-6 text-white flex items-center gap-4">
            <div className="bg-white rounded-xl p-1.5 shrink-0">
              <Image
                src={PROMED_ASSETS.logoTight}
                alt="Promed Clinics"
                width={44}
                height={46}
                className="h-10 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div>
              <h1 className="text-lg font-extrabold">
                {needsBootstrap
                  ? locale === 'ar'
                    ? 'إعداد مدير النظام الأعلى (أول تشغيل)'
                    : 'First-Run Clinic Admin Setup'
                  : locale === 'ar'
                  ? 'بوابة إدارة عيادات بروميد'
                  : 'Promed Clinic Management'}
              </h1>
              <p className="text-xs text-white/80 mt-0.5">
                {locale === 'ar'
                  ? 'نظام الإدارة الطبية، السجلات الإلكترونية، والتأمين الدولي'
                  : 'Staff, Clinical EMR, Billing & International Insurance'}
              </p>
            </div>
          </div>

          <div className="p-6 space-y-4">
            {checking ? (
              <p className="text-sm text-center text-slate-500 py-6">
                {locale === 'ar' ? 'جاري التحقق من النظام...' : 'Checking clinic security status...'}
              </p>
            ) : configPending ? (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 space-y-2">
                <p className="font-bold">
                  {locale === 'ar'
                    ? 'بانتظار ربط بيئة Supabase'
                    : 'Supabase Environment Configuration Pending'}
                </p>
                <p>
                  {locale === 'ar'
                    ? 'أضف متغيرات NEXT_PUBLIC_SUPABASE_URL و NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY و SUPABASE_SECRET_KEY لتفعيل تسجيل الدخول الآمن والمصادقة الثنائية.'
                    : 'Configure NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY to enable Supabase Auth and clinic portal operations.'}
                </p>
              </div>
            ) : needsBootstrap ? (
              <form onSubmit={handleBootstrap} className="space-y-3.5">
                <div className="rounded-xl bg-[#F4F1FA] border border-[#DCD1EE] p-3 text-xs text-[#441A8D] flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {locale === 'ar'
                      ? 'أنشئ حساب مدير النظام الأعلى لتأمين المنصة. يتم قفل هذا الإعداد تلقائياً بعد الإنشاء.'
                      : 'Claim the initial Super Administrator account to secure this clinic installation. This route locks permanently once claimed.'}
                  </span>
                </div>
                <input
                  type="text"
                  required
                  placeholder={locale === 'ar' ? 'الاسم الكامل (بالإنجليزية)' : 'Administrator Name (English)'}
                  value={fullNameEn}
                  onChange={(e) => setFullNameEn(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder={locale === 'ar' ? 'الاسم الكامل (بالعربية)' : 'Administrator Name (Arabic)'}
                  value={fullNameAr}
                  onChange={(e) => setFullNameAr(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  type="email"
                  required
                  placeholder={locale === 'ar' ? 'البريد الإلكتروني الرسمي للمدير' : 'Administrator Email'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder={locale === 'ar' ? 'كلمة مرور قوية (8 أحرف على الأقل)' : 'Strong Password (min 8 chars)'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
                  className="w-full rounded-full bg-[#650B96] hover:bg-[#441A8D] text-white font-bold text-sm py-3 cursor-pointer"
                >
                  {submitting
                    ? locale === 'ar'
                      ? 'جاري الإنشاء...'
                      : 'Securing Account...'
                    : locale === 'ar'
                    ? 'إنشاء حساب المدير والدخول'
                    : 'Claim Super Admin & Enter'}
                </button>
              </form>
            ) : forgotMode ? (
              <form onSubmit={handlePasswordReset} className="space-y-3.5">
                <p className="text-xs text-slate-600">
                  {locale === 'ar'
                    ? 'أدخل بريدك الإلكتروني الوظيفي لإرسال رابط إعادة تعيين كلمة المرور عبر Supabase Auth.'
                    : 'Enter your staff email address to receive a secure Supabase password reset link.'}
                </p>
                <input
                  type="email"
                  required
                  placeholder={locale === 'ar' ? 'البريد الإلكتروني الوظيفي' : 'Staff Email'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                {errorMsg && (
                  <p role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                    {errorMsg}
                  </p>
                )}
                {resetSentMsg && (
                  <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                    {resetSentMsg}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#206EB6] hover:bg-[#195a96] text-white font-bold text-sm py-3 cursor-pointer"
                >
                  <MailCheck className="w-4 h-4" />
                  <span>{locale === 'ar' ? 'إرسال رابط الاستعادة' : 'Send Reset Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(false);
                    setErrorMsg(null);
                    setResetSentMsg(null);
                  }}
                  className="w-full text-xs font-semibold text-[#441A8D] hover:underline cursor-pointer"
                >
                  {locale === 'ar' ? 'العودة لتسجيل الدخول' : 'Back to Sign In'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-3.5">
                <input
                  type="email"
                  required
                  placeholder={locale === 'ar' ? 'البريد الإلكتروني الوظيفي' : 'Staff Email'}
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

                {mfaRequired && (
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    placeholder={locale === 'ar' ? 'رمز التحقق الثنائي (6 أرقام)' : '6-Digit TOTP MFA Code'}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    className="w-full rounded-xl border border-[#441A8D] px-3.5 py-2.5 text-sm font-mono"
                  />
                )}

                {errorMsg && (
                  <p role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#650B96] hover:bg-[#441A8D] text-white font-bold text-sm py-3 cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  <span>
                    {submitting
                      ? locale === 'ar'
                        ? 'جاري تسجيل الدخول...'
                        : 'Signing In...'
                      : locale === 'ar'
                      ? 'تسجيل الدخول'
                      : 'Sign In to Clinic Portal'}
                  </span>
                </button>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(true);
                      setErrorMsg(null);
                    }}
                    className="text-xs font-semibold text-[#206EB6] hover:underline cursor-pointer"
                  >
                    {locale === 'ar' ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
