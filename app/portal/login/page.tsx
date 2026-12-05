'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';
import { PROMED_ASSETS } from '@/lib/tokens';

export default function PortalLoginPage() {
  const router = useRouter();
  const { locale, setLocale } = useI18n();
  const { user, setSession } = useAuth();

  const [checking, setChecking] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [hasEnvPasscode, setHasEnvPasscode] = useState(false);
  const [usePasscodeMode, setUsePasscodeMode] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);

  const [fullNameEn, setFullNameEn] = useState('');
  const [fullNameAr, setFullNameAr] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user && user.role_code !== 'patient') {
      router.replace('/portal');
      return;
    }
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((data) => {
        setNeedsBootstrap(Boolean(data.needsBootstrap));
        setHasEnvPasscode(Boolean(data.hasEnvPasscode));
      })
      .finally(() => setChecking(false));
  }, [user, router]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, fullNameEn, fullNameAr, password }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || 'Setup failed');
      } else {
        setSession(body.token, body.user);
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: usePasscodeMode ? undefined : email,
          password,
          totpCode: totpCode || undefined,
          mode: usePasscodeMode ? 'passcode' : 'credentials',
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        if (body.mfaRequired) setMfaRequired(true);
        setErrorMsg(body.error || 'Authentication failed');
      } else if (body.user.role_code === 'patient') {
        setErrorMsg(
          locale === 'ar'
            ? 'هذا الحساب خاص ببوابة المرضى.'
            : 'Patient accounts sign in at the Patient Portal.'
        );
      } else {
        setSession(body.token, body.user);
        router.push('/portal');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#FAF8FD] via-[#F2ECF9] to-[#E6DCF5] flex flex-col justify-center px-4 py-10">
      <div className="max-w-md w-full mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <Link href="/" className="text-xs font-bold text-[#441A8D] hover:underline">
            {locale === 'ar' ? '← العودة لموقع العيادة' : '← Back to Public Website'}
          </Link>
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
            ) : (
              <form onSubmit={handleLogin} className="space-y-3.5">
                {hasEnvPasscode && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setUsePasscodeMode((p) => !p)}
                      className="text-xs font-semibold text-[#206EB6] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>
                        {usePasscodeMode
                          ? locale === 'ar'
                            ? 'الدخول بالبريد وكلمة المرور'
                            : 'Use Email & Password'
                          : locale === 'ar'
                          ? 'الدخول برمز الطوارئ'
                          : 'Use Admin Passcode'}
                      </span>
                    </button>
                  </div>
                )}

                {!usePasscodeMode && (
                  <input
                    type="email"
                    required
                    placeholder={locale === 'ar' ? 'البريد الإلكتروني الوظيفي' : 'Staff Email'}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                )}
                <input
                  type="password"
                  required
                  placeholder={
                    usePasscodeMode
                      ? locale === 'ar'
                        ? 'رمز الإدارة'
                        : 'Admin Passcode'
                      : locale === 'ar'
                      ? 'كلمة المرور'
                      : 'Password'
                  }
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
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
