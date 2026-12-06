'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  Clock,
  CreditCard,
  FileWarning,
  Globe,
  Users,
} from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';
import { DirectionalChevron } from '@/components/InteractiveCard';
import { formatCurrency } from '@/lib/domain/finance';

interface DashboardPayload {
  today: string;
  kpis: {
    todayAppointments: number;
    upcomingAppointments: number;
    waitingPatients: number;
    completedConsultations: number;
    cancelledAppointments: number;
    newPatientsToday: number;
    totalPatients: number;
    dailyRevenuePiastres: number;
    outstandingBalancePiastres: number;
    pendingClaimsCount: number;
    newInternationalEnquiries: number;
  };
  alerts: {
    pendingConfirmSettingsCount: number;
    unreviewedLabsCount: number;
    newInternationalEnquiries: number;
  };
  availableDoctorsToday: Array<{
    id: string;
    display_name_en: string;
    display_name_ar: string;
    specialty_en: string;
    specialty_ar: string;
    start_time: string;
    end_time: string;
    on_leave: boolean;
  }>;
  todayAppointments: Array<{
    id: string;
    reference_code: string;
    start_time: string;
    status: string;
    patient_name: string;
    patient_number: string;
    doctor_en: string;
    doctor_ar: string;
    specialty_en: string;
    specialty_ar: string;
    queue_number: number | null;
  }>;
}

export function DashboardModule({ onNavigate }: { onNavigate: (tab: 'reception' | 'insurance' | 'admin' | 'emr') => void }) {
  const { locale } = useI18n();
  const { authFetch } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch('/api/portal/dashboard')
      .then(async (r) => {
        if (!r.ok) throw new Error('Unable to load live dashboard');
        return r.json();
      })
      .then(setData)
      .catch((err) => setError(err.message));
  }, [authFetch]);

  if (error) return <p className="text-sm text-red-700 bg-red-50 p-4 rounded-xl">{error}</p>;
  if (!data) return <p className="text-sm text-slate-500 p-4">Loading live clinic metrics...</p>;

  const k = data.kpis;
  const kpiCards = [
    { labelEn: "Today's Appointments", labelAr: 'مواعيد اليوم', value: k.todayAppointments, icon: CalendarCheck },
    { labelEn: 'Upcoming Appointments', labelAr: 'المواعيد القادمة', value: k.upcomingAppointments, icon: Clock },
    { labelEn: 'Waiting Patients', labelAr: 'مرضى في الانتظار', value: k.waitingPatients, icon: Users },
    { labelEn: 'Completed Today', labelAr: 'كشوفات مكتملة اليوم', value: k.completedConsultations, icon: CalendarCheck },
    { labelEn: 'Cancelled Today', labelAr: 'ملغاة اليوم', value: k.cancelledAppointments, icon: FileWarning },
    { labelEn: 'Total / New Patients', labelAr: 'إجمالي / جدد اليوم', value: `${k.totalPatients} (+${k.newPatientsToday})`, icon: Users },
    { labelEn: 'Daily Revenue (EGP)', labelAr: 'إيراد اليوم (ج.م)', value: formatCurrency(k.dailyRevenuePiastres, 'EGP', locale), icon: CreditCard },
    { labelEn: 'Outstanding Balances', labelAr: 'أرصدة مستحقة', value: formatCurrency(k.outstandingBalancePiastres, 'EGP', locale), icon: CreditCard },
    { labelEn: 'Pending Insurance Claims', labelAr: 'مطالبات تأمين معلقة', value: k.pendingClaimsCount, icon: Globe },
  ];

  return (
    <div className="space-y-6">
      {/* Live Operational Alerts */}
      {(data.alerts.pendingConfirmSettingsCount > 0 ||
        data.alerts.unreviewedLabsCount > 0 ||
        data.alerts.newInternationalEnquiries > 0) && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{locale === 'ar' ? 'تنبيهات تشغيلية من قاعدة البيانات' : 'Live Operational Alerts'}</span>
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            {data.alerts.pendingConfirmSettingsCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="group inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 font-semibold shadow-xs hover:border-[#441A8D] hover:bg-amber-100/70 active:scale-[0.98] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D]"
              >
                <span>
                  {data.alerts.pendingConfirmSettingsCount}{' '}
                  {locale === 'ar' ? 'حقول بيانات عيادة بانتظار التأكيد' : 'clinic settings pending confirmation'}
                </span>
                <DirectionalChevron locale={locale} className="w-3.5 h-3.5 text-amber-800" />
              </button>
            )}
            {data.alerts.newInternationalEnquiries > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('insurance')}
                className="group inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 font-semibold shadow-xs hover:border-[#441A8D] hover:bg-amber-100/70 active:scale-[0.98] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D]"
              >
                <span>
                  {data.alerts.newInternationalEnquiries}{' '}
                  {locale === 'ar' ? 'استفسارات مرضى دوليين قيد المتابعة' : 'active international patient enquiries'}
                </span>
                <DirectionalChevron locale={locale} className="w-3.5 h-3.5 text-amber-800" />
              </button>
            )}
            {data.alerts.unreviewedLabsCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('emr')}
                className="group inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 font-semibold shadow-xs hover:border-[#441A8D] hover:bg-amber-100/70 active:scale-[0.98] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D]"
              >
                <span>
                  {data.alerts.unreviewedLabsCount}{' '}
                  {locale === 'ar' ? 'نتائج تحاليل بانتظار مراجعة الطبيب' : 'lab results awaiting clinician review'}
                </span>
                <DirectionalChevron locale={locale} className="w-3.5 h-3.5 text-amber-800" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* KPI Grid (100% live DB metrics, tabular numerals) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.labelEn}
              className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  {locale === 'ar' ? card.labelAr : card.labelEn}
                </p>
                <p className="text-xl font-extrabold text-[#0F172A] mt-1 tabular-nums">{card.value}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#F4F1FA] text-[#441A8D] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Today's Appointments Table */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900">
              {locale === 'ar' ? `جدول مواعيد اليوم (${data.today})` : `Today's Schedule (${data.today})`}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('reception')}
              className="text-xs font-bold text-[#441A8D] hover:underline cursor-pointer"
            >
              {locale === 'ar' ? 'فتح الاستقبال والتقويم' : 'Open Reception Calendar'}
            </button>
          </div>
          {data.todayAppointments.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {locale === 'ar' ? 'لا توجد مواعيد مسجلة اليوم.' : 'No appointments scheduled for today.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pe-3 text-start">{locale === 'ar' ? 'الوقت' : 'Time'}</th>
                    <th className="py-2 pe-3 text-start">{locale === 'ar' ? 'المريض' : 'Patient'}</th>
                    <th className="py-2 pe-3 text-start">{locale === 'ar' ? 'العيادة' : 'Clinic'}</th>
                    <th className="py-2 text-start">{locale === 'ar' ? 'الحالة' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.todayAppointments.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pe-3 font-mono tabular-nums">{a.start_time}</td>
                      <td className="py-2.5 pe-3 font-semibold">
                        {a.patient_name} <span className="text-slate-400 font-mono">({a.patient_number})</span>
                      </td>
                      <td className="py-2.5 pe-3">{locale === 'ar' ? a.specialty_ar : a.specialty_en}</td>
                      <td className="py-2.5 font-semibold uppercase text-[#441A8D]">
                        {a.status} {a.queue_number ? `· Q#${a.queue_number}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Doctor Availability Today */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="font-bold text-slate-900">
            {locale === 'ar' ? 'توافر العيادات والأطباء اليوم' : 'Doctor Availability Today'}
          </h3>
          {data.availableDoctorsToday.length === 0 ? (
            <p className="text-xs text-slate-500">No shifts configured for today.</p>
          ) : (
            <div className="space-y-2">
              {data.availableDoctorsToday.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      {locale === 'ar' ? doc.display_name_ar : doc.display_name_en}
                    </p>
                    <p className="text-slate-500">{locale === 'ar' ? doc.specialty_ar : doc.specialty_en}</p>
                  </div>
                  <div className="text-end tabular-nums">
                    <p className="font-mono text-slate-700">
                      {doc.start_time}–{doc.end_time}
                    </p>
                    <p className={`font-bold ${doc.on_leave ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {doc.on_leave
                        ? locale === 'ar'
                          ? 'في إجازة'
                          : 'On Leave'
                        : locale === 'ar'
                        ? 'متاح'
                        : 'Available'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
