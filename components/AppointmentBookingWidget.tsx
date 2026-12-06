'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Calendar, CheckCircle2, Clock } from 'lucide-react';
import { useI18n } from './AppProviders';

export interface BookingSpecialty {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
}

export interface BookingDoctor {
  id: string;
  specialty_id: string;
  display_name_en: string;
  display_name_ar: string;
}

interface TimeSlot {
  startTime: string;
  endTime: string;
  available: boolean;
  reason?: string;
}

function getCairoTodayIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function getDefaultCairoDate(now = new Date()): string {
  const todayIso = getCairoTodayIso(now);
  const cairoTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);

  const [y, m, d] = todayIso.split('-').map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d));
  if (cairoTime >= '17:30' || cursor.getUTCDay() === 5) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  while (cursor.getUTCDay() === 5) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return cursor.toISOString().slice(0, 10);
}

export function AppointmentBookingWidget({
  specialties,
  doctors,
  initialSpecialtyId,
  initialDoctorId,
  compact = false,
}: {
  specialties: BookingSpecialty[];
  doctors: BookingDoctor[];
  initialSpecialtyId?: string;
  initialDoctorId?: string;
  compact?: boolean;
}) {
  const { locale, t } = useI18n();
  const resolvedInitialSpecialtyId = (() => {
    if (initialSpecialtyId && specialties.some((s) => s.id === initialSpecialtyId)) {
      return initialSpecialtyId;
    }
    if (initialDoctorId) {
      const matchedDoc = doctors.find((d) => d.id === initialDoctorId);
      if (matchedDoc) return matchedDoc.specialty_id;
    }
    return specialties[0]?.id ?? '';
  })();

  const [specialtyId, setSpecialtyId] = useState<string>(resolvedInitialSpecialtyId);

  const filteredDoctors = useMemo(
    () => doctors.filter((d) => d.specialty_id === specialtyId),
    [doctors, specialtyId]
  );

  const [doctorId, setDoctorId] = useState<string>(() => {
    if (initialDoctorId) return initialDoctorId;
    const firstForSpec = doctors.find((d) => d.specialty_id === resolvedInitialSpecialtyId);
    return firstForSpec?.id ?? doctors[0]?.id ?? '';
  });

  const activeDoctorId = useMemo(() => {
    if (filteredDoctors.some((d) => d.id === doctorId)) return doctorId;
    return filteredDoctors[0]?.id ?? '';
  }, [filteredDoctors, doctorId]);

  const [appointmentDate, setAppointmentDate] = useState<string>(() => getDefaultCairoDate());
  const [slots, setSlots] = useState<TimeSlot[] | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [patientName, setPatientName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    referenceCode: string;
    appointmentDate: string;
    startTime: string;
    specialtyEn: string;
    specialtyAr: string;
    previewMode?: boolean;
  } | null>(null);

  const handleSpecialtyChange = (newSpecId: string) => {
    setSpecialtyId(newSpecId);
    const firstDoc = doctors.find((d) => d.specialty_id === newSpecId);
    setDoctorId(firstDoc?.id ?? '');
    setSlots(null);
    setSelectedTime('');
    setErrorMsg(null);
  };

  const handleCheckAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConfirmation(null);
    if (!activeDoctorId || !appointmentDate) {
      setErrorMsg(locale === 'ar' ? 'يرجى اختيار العيادة والتاريخ' : 'Please select a doctor and date.');
      return;
    }
    setLoadingSlots(true);
    try {
      const res = await fetch(
        `/api/public/availability?doctorId=${encodeURIComponent(activeDoctorId)}&date=${encodeURIComponent(appointmentDate)}`
      );
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not load availability');
        setSlots(null);
      } else {
        setSlots(data.slots ?? []);
        setSelectedTime('');
      }
    } catch {
      setErrorMsg(locale === 'ar' ? 'تعذر الاتصال بالخادم' : 'Network error loading schedule');
    } finally {
      setLoadingSlots(false);
    }
  };

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedTime) {
      setErrorMsg(t.bookingWidget.chooseTimeSlot);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          specialtyId,
          doctorId: activeDoctorId,
          appointmentDate,
          startTime: selectedTime,
          patientName,
          phone,
          email,
          reasonForVisit: reason,
          preferredLanguage: locale,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Booking failed');
      } else {
        setConfirmation(data);
        setSlots((prev) =>
          prev
            ? prev.map((s) => (s.startTime === selectedTime ? { ...s, available: false, reason: 'booked' } : s))
            : null
        );
      }
    } catch {
      setErrorMsg(locale === 'ar' ? 'حدث خطأ أثناء تأكيد الحجز' : 'Error submitting booking');
    } finally {
      setSubmitting(false);
    }
  };

  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="bg-white rounded-2xl shadow-lg border border-[#DCD1EE] overflow-hidden">
      {/* Purple Card Header matching approved reference */}
      <div className="bg-gradient-to-r from-[#441A8D] to-[#650B96] px-5 py-4 text-white flex items-center gap-2.5">
        <Calendar className="w-5 h-5 shrink-0" />
        <h3 className="text-base sm:text-lg font-bold">{t.bookingWidget.title}</h3>
      </div>

      <div className="p-5 space-y-4">
        {confirmation ? (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-2.5 text-sm">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-base">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{t.bookingWidget.bookingConfirmed}</span>
            </div>
            <p className="text-slate-700">
              {t.bookingWidget.referenceLabel}:{' '}
              <span className="font-mono font-bold text-[#441A8D]" data-testid="booking-reference">
                {confirmation.referenceCode}
              </span>
            </p>
            <p className="text-slate-600 tabular-nums">
              {locale === 'ar' ? confirmation.specialtyAr : confirmation.specialtyEn} ·{' '}
              {confirmation.appointmentDate} · {confirmation.startTime}
            </p>
            {confirmation.previewMode && (
              <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {locale === 'ar'
                  ? 'وضع المعاينة التجريبي: يرجى تأكيد الموعد مع الاستقبال على 01025326395 عند التشغيل الفعلي.'
                  : 'Preview booking session: connect clinic database or call 010 25326395 to confirm live clinic scheduling.'}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setConfirmation(null);
                setPatientName('');
                setPhone('');
                setEmail('');
                setReason('');
                setSelectedTime('');
              }}
              className="mt-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#441A8D] text-white text-xs font-semibold hover:bg-[#650B96] transition-colors cursor-pointer"
            >
              {locale === 'ar' ? 'حجز موعد آخر' : 'Book Another Appointment'}
            </button>
          </div>
        ) : (
          <>
            <form onSubmit={handleCheckAvailability} className="space-y-3">
              <div>
                <label className="sr-only" htmlFor="booking-specialty">
                  {t.bookingWidget.selectSpecialty}
                </label>
                <select
                  id="booking-specialty"
                  aria-label={t.bookingWidget.selectSpecialty}
                  value={specialtyId}
                  onChange={(e) => handleSpecialtyChange(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#DCD1EE] bg-white px-3.5 py-2.5 text-sm text-slate-800 cursor-pointer hover:border-[#441A8D] focus:border-[#650B96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D] transition-colors"
                >
                  {specialties.map((s) => (
                    <option key={s.id} value={s.id}>
                      {locale === 'ar' ? s.name_ar : s.name_en}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="sr-only" htmlFor="booking-doctor">
                  {t.bookingWidget.selectDoctor}
                </label>
                <select
                  id="booking-doctor"
                  aria-label={t.bookingWidget.selectDoctor}
                  value={activeDoctorId}
                  onChange={(e) => {
                    setDoctorId(e.target.value);
                    setSlots(null);
                    setSelectedTime('');
                    setErrorMsg(null);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[#DCD1EE] bg-white px-3.5 py-2.5 text-sm text-slate-800 cursor-pointer hover:border-[#441A8D] focus:border-[#650B96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D] transition-colors"
                >
                  {filteredDoctors.length > 0 ? (
                    filteredDoctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {locale === 'ar' ? d.display_name_ar : d.display_name_en}
                      </option>
                    ))
                  ) : (
                    <option value="">
                      {locale === 'ar'
                        ? 'لا يوجد جدول متاح لهذا التخصص حالياً'
                        : 'No clinic schedule available for this specialty'}
                    </option>
                  )}
                </select>
              </div>

              <div>
                <label className="sr-only" htmlFor="booking-date">
                  {t.bookingWidget.chooseDate}
                </label>
                <input
                  id="booking-date"
                  aria-label={t.bookingWidget.chooseDate}
                  type="date"
                  min={getCairoTodayIso()}
                  value={appointmentDate}
                  onChange={(e) => {
                    setAppointmentDate(e.target.value);
                    setSlots(null);
                    setSelectedTime('');
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[#DCD1EE] bg-white px-3.5 py-2.5 text-sm text-slate-800 cursor-pointer hover:border-[#441A8D] focus:border-[#650B96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D] tabular-nums transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={loadingSlots || !activeDoctorId}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full bg-[#650B96] hover:bg-[#441A8D] disabled:opacity-60 text-white font-semibold text-sm py-3 px-5 shadow-sm transition-colors cursor-pointer"
              >
                <span>{loadingSlots ? t.bookingWidget.loadingSlots : t.bookingWidget.checkAvailability}</span>
                <ArrowIcon className="w-4 h-4 shrink-0" />
              </button>
            </form>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}

            {slots !== null && (
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <p className="text-xs font-bold text-[#441A8D] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{t.bookingWidget.availableSlots}</span>
                </p>

                {slots.filter((s) => s.available).length === 0 ? (
                  <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-3">{t.bookingWidget.noSlots}</p>
                ) : (
                  <div className={`grid ${compact ? 'grid-cols-3' : 'grid-cols-3 sm:grid-cols-4'} gap-2 max-h-48 overflow-y-auto p-1`}>
                    {slots
                      .filter((s) => s.available)
                      .map((slot) => (
                        <button
                          key={slot.startTime}
                          type="button"
                          aria-pressed={selectedTime === slot.startTime}
                          onClick={() => setSelectedTime(slot.startTime)}
                          className={`min-h-[44px] py-2 px-2.5 rounded-xl text-xs font-bold tabular-nums border transition-all cursor-pointer active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D] ${
                            selectedTime === slot.startTime
                              ? 'bg-[#441A8D] text-white border-[#441A8D] shadow-sm'
                              : 'bg-white text-[#441A8D] border-[#DCD1EE] shadow-[0_1px_4px_rgba(68,26,141,0.06)] hover:border-[#441A8D] hover:bg-[#F4F1FA]'
                          }`}
                        >
                          {slot.startTime}
                        </button>
                      ))}
                  </div>
                )}

                {selectedTime && (
                  <form onSubmit={handleBookSubmit} className="space-y-2.5 pt-2 border-t border-slate-100">
                    <input
                      type="text"
                      required
                      placeholder={t.bookingWidget.patientName}
                      aria-label={t.bookingWidget.patientName}
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#650B96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D]"
                    />
                    <input
                      type="tel"
                      required
                      placeholder={t.bookingWidget.phone}
                      aria-label={t.bookingWidget.phone}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#650B96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D]"
                    />
                    <input
                      type="email"
                      placeholder={t.bookingWidget.emailOptional}
                      aria-label={t.bookingWidget.emailOptional}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#650B96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D]"
                    />
                    {!compact && (
                      <input
                        type="text"
                        placeholder={t.bookingWidget.reasonOptional}
                        aria-label={t.bookingWidget.reasonOptional}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#650B96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D]"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-full bg-[#206EB6] hover:bg-[#195a96] disabled:opacity-60 text-white font-semibold text-sm py-2.5 px-4 transition-colors cursor-pointer"
                    >
                      {submitting ? t.common.loading : `${t.bookingWidget.confirmBooking} (${selectedTime})`}
                    </button>
                  </form>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
