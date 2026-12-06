'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarClock,
  CreditCard,
  FileHeart,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';
import { PROMED_ASSETS } from '@/lib/tokens';

export type PortalSection =
  | 'dashboard'
  | 'reception'
  | 'patients'
  | 'emr'
  | 'doctors'
  | 'finance'
  | 'insurance'
  | 'notifications'
  | 'admin';

export function PortalShell({
  activeSection,
  onSelectSection,
  children,
}: {
  activeSection: PortalSection;
  onSelectSection: (s: PortalSection) => void;
  children: React.ReactNode;
}) {
  const { locale, setLocale } = useI18n();
  const { user, clearSession, authFetch } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mfaModal, setMfaModal] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<{ factorId: string; secret: string; otpauthUrl: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaStatusMsg, setMfaStatusMsg] = useState<string | null>(null);

  const perms = new Set(user?.permissions ?? []);
  const isAdmin = user?.role_code === 'super_admin';
  const has = (p: string) => isAdmin || perms.has(p);

  const navItems: Array<{
    id: PortalSection;
    labelEn: string;
    labelAr: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { id: 'dashboard', labelEn: 'Dashboard', labelAr: 'لوحة التحكم', icon: LayoutDashboard, visible: has('dashboard:view') },
    { id: 'reception', labelEn: 'Reception & Calendar', labelAr: 'الاستقبال والمواعيد', icon: CalendarClock, visible: has('appointments:read') },
    { id: 'patients', labelEn: 'Patients', labelAr: 'إدارة المرضى', icon: Users, visible: has('patients:read') },
    { id: 'emr', labelEn: 'Medical Records & Lab', labelAr: 'السجل الطبي والمعمل', icon: FileHeart, visible: has('emr:read') || has('lab:results_write') },
    { id: 'doctors', labelEn: 'Doctors & Schedules', labelAr: 'الأطباء والجداول', icon: Stethoscope, visible: has('doctors:read') },
    { id: 'finance', labelEn: 'Billing & Finance', labelAr: 'الفواتير والمالية', icon: CreditCard, visible: has('billing:read') || has('billing:reconcile') },
    { id: 'insurance', labelEn: 'Insurance & Int’l Desk', labelAr: 'التأمين والمرضى الدوليين', icon: Globe, visible: has('insurance:read') || has('international:manage') },
    { id: 'notifications', labelEn: 'Notifications', labelAr: 'الإشعارات والقوالب', icon: Bell, visible: has('notifications:send') },
    { id: 'admin', labelEn: 'Admin, CMS & Audit', labelAr: 'الإدارة والتدقيق', icon: Settings, visible: has('admin:settings') || has('admin:users') || has('cms:manage') || has('audit:read') },
  ];

  const startMfaSetup = async () => {
    setMfaModal(true);
    setMfaStatusMsg(null);
    const res = await authFetch('/api/auth/mfa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'setup' }),
    });
    if (res.ok) setMfaSetup(await res.json());
  };

  const confirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/auth/mfa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'enable',
        factorId: mfaSetup?.factorId,
        totpCode: mfaCode,
      }),
    });
    if (res.ok) {
      setMfaStatusMsg(locale === 'ar' ? 'تم تفعيل التحقق الثنائي بنجاح.' : 'MFA enabled on your account.');
      setMfaSetup(null);
      setMfaCode('');
    } else {
      const b = await res.json();
      setMfaStatusMsg(b.error || 'Verification failed');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 start-0 z-40 w-64 bg-[#0F172A] text-slate-200 flex flex-col transition-transform lg:static lg:ltr:translate-x-0 lg:rtl:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : 'max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full'
        }`}
      >
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="bg-white rounded-lg p-1 shrink-0">
              <Image
                src={PROMED_ASSETS.logoTight}
                alt="Promed"
                width={32}
                height={34}
                className="h-8 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-white truncate">Promed Clinics</p>
              <p className="text-[11px] text-slate-400 truncate">Hurghada Operations</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Clinic Management Navigation">
          {navItems
            .filter((n) => n.visible)
            .map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectSection(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors text-start cursor-pointer ${
                    active
                      ? 'bg-[#441A8D] text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{locale === 'ar' ? item.labelAr : item.labelEn}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2 text-xs">
          <div className="px-2 py-1.5 rounded-lg bg-slate-800/70">
            <p className="font-bold text-white truncate">
              {locale === 'ar' ? user?.full_name_ar : user?.full_name_en}
            </p>
            <p className="text-slate-400 font-mono text-[11px]">{user?.role_code}</p>
          </div>
          <button
            type="button"
            onClick={startMfaSetup}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#206EB6]" />
            <span>{locale === 'ar' ? 'إعداد التحقق الثنائي MFA' : 'Configure TOTP MFA'}</span>
          </button>
          <Link
            href="/"
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            {locale === 'ar' ? (
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{locale === 'ar' ? 'عرض الموقع العام' : 'View Public Website'}</span>
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-15 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h2 className="text-sm sm:text-base font-extrabold text-[#441A8D] truncate">
              {locale === 'ar'
                ? navItems.find((n) => n.id === activeSection)?.labelAr
                : navItems.find((n) => n.id === activeSection)?.labelEn}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
              className="px-3 py-1.5 rounded-lg border border-[#DCD1EE] text-xs font-bold text-[#441A8D] cursor-pointer"
            >
              {locale === 'ar' ? 'EN' : 'عربي'}
            </button>
            <button
              type="button"
              onClick={() => void clearSession()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{locale === 'ar' ? 'خروج' : 'Sign Out'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 overflow-x-hidden">{children}</main>
      </div>

      {/* TOTP MFA Setup Modal */}
      {mfaModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[#441A8D]">
                {locale === 'ar' ? 'التحقق الثنائي (TOTP MFA)' : 'Two-Factor Authentication (TOTP)'}
              </h3>
              <button
                type="button"
                onClick={() => setMfaModal(false)}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {mfaSetup && (
              <form onSubmit={confirmMfa} className="space-y-3 text-xs">
                <p className="text-slate-600">
                  {locale === 'ar'
                    ? 'أضف المفتاح التالي إلى تطبيق المصادقة (Google Authenticator / Authy) ثم أدخل الرمز المكون من 6 أرقام:'
                    : 'Add this Base32 secret to your authenticator app, then enter the 6-digit code:'}
                </p>
                <p className="font-mono font-bold bg-slate-100 p-2.5 rounded-lg select-all break-all">
                  {mfaSetup.secret}
                </p>
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="123456"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
                />
                <button
                  type="submit"
                  className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer"
                >
                  {locale === 'ar' ? 'تفعيل المصادقة الثنائية' : 'Verify & Enable MFA'}
                </button>
              </form>
            )}
            {mfaStatusMsg && (
              <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 p-2.5 rounded-lg">
                {mfaStatusMsg}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
