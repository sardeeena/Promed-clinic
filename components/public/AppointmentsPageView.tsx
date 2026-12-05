'use client';

import React, { useState } from 'react';
import { CalendarSearch, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { useI18n } from '@/components/AppProviders';
import { PublicShell } from '@/components/PublicShell';
import { AppointmentBookingWidget } from '@/components/AppointmentBookingWidget';
import type { PublicClinicBundle } from '@/lib/public-data';

export function AppointmentsPageView({
  data,
  initialSpecialtyId,
  initialDoctorId,
}: {
  data: PublicClinicBundle;
  initialSpecialtyId?: string;
  initialDoctorId?: string;
}) {
  const { locale, t } = useI18n();
  const [lookupRef, setLookupRef] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    referenceCode: string;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    status: string;
    doctorId: string;
    patientName: string;
    doctorEn: string;
    doctorAr: string;
    specialtyEn: string;
    specialtyAr: string;
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupMsg, setLookupMsg] = useState<string | null>(null);
  const [newDate, setNewDate] = useState('');
  const [availableNewSlots, setAvailableNewSlots] = useState<Array<{ startTime: string; available: boolean }>>([]);
  const [newStartTime, setNewStartTime] = useState('');

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupMsg(null);
    setLookupResult(null);
    const res = await fetch(
      `/api/public/appointments/lookup?ref=${encodeURIComponent(lookupRef)}&phone=${encodeURIComponent(lookupPhone)}`
    );
    const body = await res.json();
    if (!res.ok) {
      setLookupError(body.error || 'Not found');
    } else {
      setLookupResult(body);
    }
  };

  const loadRescheduleSlots = async (dateVal: string) => {
    setNewDate(dateVal);
    setNewStartTime('');
    if (!lookupResult || !dateVal) return;
    const res = await fetch(
      `/api/public/availability?doctorId=${lookupResult.doctorId}&date=${encodeURIComponent(dateVal)}`
    );
    const body = await res.json();
    setAvailableNewSlots((body.slots ?? []).filter((s: { available: boolean }) => s.available));
  };

  const handleAction = async (action: 'cancel' | 'reschedule') => {
    if (!lookupResult) return;
    setLookupError(null);
    setLookupMsg(null);
    const res = await fetch('/api/public/appointments/lookup', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        referenceCode: lookupResult.referenceCode,
        phone: lookupPhone,
        action,
        newDate: action === 'reschedule' ? newDate : undefined,
        newStartTime: action === 'reschedule' ? newStartTime : undefined,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setLookupError(body.error || 'Action failed');
    } else {
      setLookupResult((prev) =>
        prev
          ? {
              ...prev,
              status: body.status,
              appointmentDate: body.appointmentDate ?? prev.appointmentDate,
              startTime: body.startTime ?? prev.startTime,
            }
          : null
      );
      setLookupMsg(
        action === 'cancel'
          ? locale === 'ar'
            ? 'تم إلغاء الموعد وفق سياسة العيادة.'
            : 'Appointment cancelled according to clinic policy.'
          : locale === 'ar'
          ? 'تم إعادة جدولة الموعد بنجاح.'
          : 'Appointment rescheduled successfully.'
      );
    }
  };

  return (
    <PublicShell
      contact={data.contact}
      whatsappNumber={data.whatsappNumber}
      specialties={data.specialties}
    >
      <section className="py-12 bg-gradient-to-br from-[#FAF8FD] to-[#EDE7F7] border-b border-[#DCD1EE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-2">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#441A8D]">{t.nav.appointments}</h1>
          <p className="text-base text-slate-700 max-w-2xl">
            {locale === 'ar'
              ? 'احجز موعدك أونلاين بتوقيت مصر أو استعلم عن حالة حجز قائم لتعديله أو إلغائه.'
              : 'Book your outpatient visit online in Egypt local time, or manage an existing appointment by reference code.'}
          </p>
        </div>
      </section>

      <section className="py-12 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-6">
            <AppointmentBookingWidget
              specialties={data.specialties}
              doctors={data.doctors}
              initialSpecialtyId={initialSpecialtyId}
              initialDoctorId={initialDoctorId}
            />
          </div>

          <div className="lg:col-span-6 bg-[#FAF8FD] rounded-2xl border border-[#DCD1EE] p-6 space-y-5">
            <div className="flex items-center gap-2.5 text-[#441A8D]">
              <CalendarSearch className="w-5 h-5" />
              <h2 className="text-lg font-extrabold">
                {locale === 'ar' ? 'الاستعلام عن موعد أو تعديله' : 'Manage Existing Appointment'}
              </h2>
            </div>

            <form onSubmit={handleLookup} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder={locale === 'ar' ? 'رقم المرجع (مثال PRM-2026-...)' : 'Reference Code (e.g. PRM-2026-...)'}
                value={lookupRef}
                onChange={(e) => setLookupRef(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
              />
              <input
                type="tel"
                required
                placeholder={locale === 'ar' ? 'رقم الهاتف المستخدم في الحجز' : 'Booking Phone Number'}
                value={lookupPhone}
                onChange={(e) => setLookupPhone(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                className="sm:col-span-2 rounded-full bg-[#441A8D] hover:bg-[#650B96] text-white font-bold text-sm py-2.5 px-5 transition-colors cursor-pointer"
              >
                {locale === 'ar' ? 'بحث عن الموعد' : 'Look Up Appointment'}
              </button>
            </form>

            {lookupError && (
              <p role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                {lookupError}
              </p>
            )}

            {lookupMsg && (
              <p className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{lookupMsg}</span>
              </p>
            )}

            {lookupResult && (
              <div className="bg-white rounded-xl border border-[#DCD1EE] p-4 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#441A8D]">{lookupResult.referenceCode}</span>
                  <span className="font-bold text-slate-800 uppercase text-xs">{lookupResult.status}</span>
                </div>
                <p className="text-slate-700 font-semibold">
                  {locale === 'ar' ? lookupResult.specialtyAr : lookupResult.specialtyEn} —{' '}
                  {locale === 'ar' ? lookupResult.doctorAr : lookupResult.doctorEn}
                </p>
                <p className="text-slate-600 tabular-nums">
                  {lookupResult.appointmentDate} · {lookupResult.startTime}
                </p>

                {!['cancelled', 'completed', 'no_show'].includes(lookupResult.status) && (
                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={newDate}
                        onChange={(e) => loadRescheduleSlots(e.target.value)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs tabular-nums"
                      />
                      {availableNewSlots.length > 0 && (
                        <select
                          value={newStartTime}
                          onChange={(e) => setNewStartTime(e.target.value)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs tabular-nums"
                        >
                          <option value="">{locale === 'ar' ? 'اختر وقتاً' : 'Select time'}</option>
                          {availableNewSlots.map((s) => (
                            <option key={s.startTime} value={s.startTime}>
                              {s.startTime}
                            </option>
                          ))}
                        </select>
                      )}
                      {newStartTime && (
                        <button
                          type="button"
                          onClick={() => handleAction('reschedule')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#206EB6] text-white text-xs font-bold cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{locale === 'ar' ? 'تأكيد التعديل' : 'Reschedule'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAction('cancel')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-bold cursor-pointer ms-auto"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{locale === 'ar' ? 'إلغاء الموعد' : 'Cancel Appointment'}</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {locale === 'ar'
                        ? 'يُسمح بالتعديل أو الإلغاء أونلاين قبل الموعد بـ 12 ساعة على الأقل.'
                        : 'Online rescheduling and cancellation require at least 12 hours notice.'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
