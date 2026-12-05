'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Plus, UserCheck } from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';

import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { hasSupabasePublicConfig } from '@/lib/supabase/config';

interface AppointmentRow {
  id: string;
  reference_code: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  status: string;
  patient_id: string;
  patient_number: string;
  patient_name: string;
  patient_phone: string;
  doctor_id: string;
  doctor_en: string;
  doctor_ar: string;
  specialty_en: string;
  specialty_ar: string;
  queue_number: number | null;
  queue_priority: string | null;
  queue_status: string | null;
}

function getCairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function ReceptionModule() {
  const { locale } = useI18n();
  const { authFetch } = useAuth();

  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('day');
  const [anchorDate, setAnchorDate] = useState(getCairoToday);
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [patients, setPatients] = useState<Array<{ id: string; patient_number: string; full_name: string; phone: string }>>([]);
  const [doctors, setDoctors] = useState<Array<{ id: string; specialty_id: string; display_name_en: string; display_name_ar: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [newBooking, setNewBooking] = useState({
    patientId: '',
    doctorId: '',
    appointmentDate: getCairoToday(),
    startTime: '10:00',
    reasonForVisit: '',
  });
  const [openSlots, setOpenSlots] = useState<string[]>([]);

  const range = useMemo(() => {
    if (viewMode === 'day') return { from: anchorDate, to: anchorDate };
    if (viewMode === 'week') return { from: anchorDate, to: addDays(anchorDate, 6) };
    const monthStart = `${anchorDate.slice(0, 7)}-01`;
    const [y, m] = anchorDate.split('-').map(Number);
    const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    return { from: monthStart, to: monthEnd };
  }, [viewMode, anchorDate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, pRes, cRes] = await Promise.all([
        authFetch(`/api/portal/appointments?from=${range.from}&to=${range.to}`),
        authFetch('/api/portal/patients'),
        fetch('/api/public/clinic'),
      ]);
      if (aRes.ok) {
        const aData = await aRes.json();
        setAppointments(aData.appointments ?? []);
      }
      if (pRes.ok) {
        const pData = await pRes.json();
        setPatients(pData.patients ?? []);
      }
      if (cRes.ok) {
        const cData = await cRes.json();
        setDoctors(cData.doctors ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch, range.from, range.to]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  useEffect(() => {
    if (!hasSupabasePublicConfig()) return;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel('reception-live-queue')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, () => {
        void loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'waiting_list_entries' }, () => {
        void loadData();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadData]);

  useEffect(() => {
    if (!newBooking.doctorId || !newBooking.appointmentDate) return;
    fetch(`/api/public/availability?doctorId=${newBooking.doctorId}&date=${newBooking.appointmentDate}`)
      .then((r) => r.json())
      .then((d) => {
        const avail = (d.slots ?? [])
          .filter((s: { available: boolean }) => s.available)
          .map((s: { startTime: string }) => s.startTime);
        setOpenSlots(avail);
        setNewBooking((prev) =>
          avail.length > 0 && !avail.includes(prev.startTime) ? { ...prev, startTime: avail[0] } : prev
        );
      });
  }, [newBooking.doctorId, newBooking.appointmentDate]);

  const createReceptionBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const doc = doctors.find((d) => d.id === newBooking.doctorId);
    if (!doc) return;
    const res = await authFetch('/api/portal/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientId: newBooking.patientId,
        doctorId: doc.id,
        specialtyId: doc.specialty_id,
        appointmentDate: newBooking.appointmentDate,
        startTime: newBooking.startTime,
        source: 'reception',
        reasonForVisit: newBooking.reasonForVisit,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setErr(body.error || 'Could not create booking');
    } else {
      setMsg(`Booked ${body.referenceCode}`);
      loadData();
    }
  };

  const updateStatus = async (appointmentId: string, status: string) => {
    setErr(null);
    const res = await authFetch('/api/portal/appointments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appointmentId, status }),
    });
    if (res.ok) loadData();
  };

  const waitingQueue = appointments.filter(
    (a) => a.status === 'checked_in' || a.status === 'waiting' || a.status === 'in_consultation'
  );

  return (
    <div className="space-y-6">
      {/* Controls & Day/Week/Month Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {(['day', 'week', 'month'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                  viewMode === m ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
                }`}
              >
                {m === 'day'
                  ? locale === 'ar'
                    ? 'يومي'
                    : 'Day'
                  : m === 'week'
                  ? locale === 'ar'
                    ? 'أسبوعي'
                    : 'Week'
                  : locale === 'ar'
                  ? 'شهري'
                  : 'Month'}
              </button>
            ))}
          </div>
          <input
            type="date"
            value={anchorDate}
            onChange={(e) => setAnchorDate(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs tabular-nums"
          />
        </div>
        <p className="text-xs font-mono text-slate-500">
          {range.from} → {range.to} ({appointments.length} {locale === 'ar' ? 'موعد' : 'appointments'})
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Book on Behalf of Patient */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h3 className="font-bold text-[#441A8D] flex items-center gap-2 text-sm">
            <Plus className="w-4 h-4" />
            <span>{locale === 'ar' ? 'حجز موعد من الاستقبال' : 'Reception Booking'}</span>
          </h3>
          <form onSubmit={createReceptionBooking} className="space-y-3 text-xs">
            <select
              required
              value={newBooking.patientId}
              onChange={(e) => setNewBooking({ ...newBooking, patientId: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 bg-white"
            >
              <option value="">{locale === 'ar' ? 'اختر المريض...' : 'Select Patient...'}</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name} ({p.patient_number})
                </option>
              ))}
            </select>

            <select
              required
              value={newBooking.doctorId}
              onChange={(e) => setNewBooking({ ...newBooking, doctorId: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 bg-white"
            >
              <option value="">{locale === 'ar' ? 'اختر الطبيب / العيادة...' : 'Select Doctor / Clinic...'}</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {locale === 'ar' ? d.display_name_ar : d.display_name_en}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                required
                value={newBooking.appointmentDate}
                onChange={(e) => setNewBooking({ ...newBooking, appointmentDate: e.target.value })}
                className="rounded-xl border border-slate-200 px-3 py-2 tabular-nums"
              />
              <select
                required
                value={newBooking.startTime}
                onChange={(e) => setNewBooking({ ...newBooking, startTime: e.target.value })}
                className="rounded-xl border border-slate-200 px-3 py-2 bg-white tabular-nums"
              >
                {openSlots.length === 0 ? (
                  <option value="">No open slots</option>
                ) : (
                  openSlots.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))
                )}
              </select>
            </div>

            <input
              type="text"
              placeholder={locale === 'ar' ? 'سبب الزيارة' : 'Reason for visit'}
              value={newBooking.reasonForVisit}
              onChange={(e) => setNewBooking({ ...newBooking, reasonForVisit: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />

            {err && <p className="text-red-700 bg-red-50 p-2 rounded-lg font-semibold">{err}</p>}
            {msg && (
              <p className="text-emerald-800 bg-emerald-50 p-2 rounded-lg font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{msg}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={openSlots.length === 0}
              className="w-full rounded-xl bg-[#650B96] hover:bg-[#441A8D] disabled:opacity-50 text-white font-bold py-2.5 cursor-pointer"
            >
              {locale === 'ar' ? 'تأكيد الحجز' : 'Book Appointment'}
            </button>
          </form>

          {/* Live Waiting List */}
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-[#206EB6]" />
              <span>{locale === 'ar' ? 'قائمة الانتظار الحالية' : 'Active Waiting Queue'}</span>
            </h4>
            {waitingQueue.length === 0 ? (
              <p className="text-xs text-slate-400">{locale === 'ar' ? 'لا يوجد مرضى بالانتظار' : 'Queue is clear.'}</p>
            ) : (
              waitingQueue.map((w) => (
                <div key={w.id} className="rounded-xl bg-[#F4F1FA] border border-[#DCD1EE] p-2.5 text-xs flex items-center justify-between">
                  <div>
                    <p className="font-bold text-[#441A8D]">
                      #{w.queue_number ?? '-'} · {w.patient_name}
                    </p>
                    <p className="text-slate-600">{w.status}</p>
                  </div>
                  {w.status !== 'in_consultation' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(w.id, 'in_consultation')}
                      className="px-2.5 py-1 rounded-lg bg-[#441A8D] text-white font-bold cursor-pointer"
                    >
                      {locale === 'ar' ? 'دخول للعيادة' : 'Call In'}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Calendar / Appointment List */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
            <Calendar className="w-4 h-4 text-[#441A8D]" />
            <span>{locale === 'ar' ? 'المواعيد وحالات الحضور' : 'Appointments & Check-In'}</span>
          </h3>

          {loading ? (
            <p className="text-xs text-slate-500 py-8 text-center">Loading calendar...</p>
          ) : appointments.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              {locale === 'ar' ? 'لا توجد مواعيد في هذه الفترة.' : 'No appointments in selected range.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pe-3 text-start">{locale === 'ar' ? 'التاريخ والوقت' : 'Date & Time'}</th>
                    <th className="py-2 pe-3 text-start">{locale === 'ar' ? 'المريض' : 'Patient'}</th>
                    <th className="py-2 pe-3 text-start">{locale === 'ar' ? 'العيادة' : 'Clinic'}</th>
                    <th className="py-2 pe-3 text-start">{locale === 'ar' ? 'الحالة' : 'Status'}</th>
                    <th className="py-2 text-start">{locale === 'ar' ? 'إجراء' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {appointments.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pe-3 tabular-nums">
                        <p className="font-mono font-bold text-[#441A8D]">{a.reference_code}</p>
                        <p className="text-slate-600">
                          {a.appointment_date} · {a.start_time}
                        </p>
                      </td>
                      <td className="py-2.5 pe-3">
                        <p className="font-bold">{a.patient_name}</p>
                        <p className="text-slate-500 tabular-nums">{a.patient_phone}</p>
                      </td>
                      <td className="py-2.5 pe-3">
                        <p>{locale === 'ar' ? a.specialty_ar : a.specialty_en}</p>
                        <p className="text-slate-500">{locale === 'ar' ? a.doctor_ar : a.doctor_en}</p>
                      </td>
                      <td className="py-2.5 pe-3 font-bold uppercase text-slate-700">{a.status}</td>
                      <td className="py-2.5 space-x-1 rtl:space-x-reverse whitespace-nowrap">
                        {(a.status === 'confirmed' || a.status === 'requested') && (
                          <button
                            type="button"
                            onClick={() => updateStatus(a.id, 'waiting')}
                            className="px-2.5 py-1 rounded-lg bg-[#206EB6] text-white font-bold cursor-pointer"
                          >
                            {locale === 'ar' ? 'تسجيل حضور' : 'Check In'}
                          </button>
                        )}
                        {a.status === 'in_consultation' && (
                          <button
                            type="button"
                            onClick={() => updateStatus(a.id, 'completed')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                          >
                            {locale === 'ar' ? 'إنهاء' : 'Complete'}
                          </button>
                        )}
                        {!['cancelled', 'completed'].includes(a.status) && (
                          <button
                            type="button"
                            onClick={() => updateStatus(a.id, 'cancelled')}
                            className="px-2.5 py-1 rounded-lg border border-red-200 text-red-700 font-bold cursor-pointer"
                          >
                            {locale === 'ar' ? 'إلغاء' : 'Cancel'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
