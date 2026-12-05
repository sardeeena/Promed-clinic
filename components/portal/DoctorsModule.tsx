'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarOff, CheckCircle2, Clock, Stethoscope } from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';

interface DoctorRow {
  id: number;
  specialty_id: number;
  display_name_en: string;
  display_name_ar: string;
  title_en: string | null;
  title_ar: string | null;
  qualifications_en: string | null;
  qualifications_ar: string | null;
  languages_spoken: string;
  license_number: string | null;
  consultation_fee_piastres: number;
  slot_duration_minutes: number;
  is_verified_profile: number;
  is_publicly_listed: number;
  is_active: number;
  specialty_en: string;
  specialty_ar: string;
  completed_consultations: number;
}

interface ScheduleRow {
  id: number;
  doctor_id: number;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  is_active: number;
}

interface LeaveRow {
  id: number;
  doctor_id: number;
  start_date: string;
  end_date: string;
  reason: string | null;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function DoctorsModule() {
  const { locale } = useI18n();
  const { authFetch, user } = useAuth();

  const [doctors, setDoctors] = useState<DoctorRow[]>([]);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [specialties, setSpecialties] = useState<Array<{ id: number; name_en: string; name_ar: string }>>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const [docForm, setDocForm] = useState({
    id: undefined as number | undefined,
    specialtyId: '',
    displayNameEn: '',
    displayNameAr: '',
    titleEn: '',
    titleAr: '',
    qualificationsEn: '',
    qualificationsAr: '',
    languagesSpoken: 'Arabic, English',
    licenseNumber: '',
    consultationFeeEgp: '0',
    slotDurationMinutes: '30',
    isVerifiedProfile: false,
    isPubliclyListed: true,
    isActive: true,
  });

  const [shiftForm, setShiftForm] = useState({
    doctorId: '',
    dayOfWeek: '0',
    startTime: '10:00',
    endTime: '18:00',
    slotDurationMinutes: '30',
    isActive: true,
  });

  const [leaveForm, setLeaveForm] = useState({
    doctorId: '',
    startDate: '',
    endDate: '',
    reason: '',
  });

  const perms = new Set(user?.permissions ?? []);
  const canManage = user?.role_code === 'super_admin' || perms.has('doctors:manage');

  const loadData = useCallback(async () => {
    const [dRes, cRes] = await Promise.all([authFetch('/api/portal/doctors'), fetch('/api/public/clinic')]);
    if (dRes.ok) {
      const d = await dRes.json();
      setDoctors(d.doctors ?? []);
      setSchedules(d.schedules ?? []);
      setLeaves(d.leaves ?? []);
    }
    if (cRes.ok) {
      const c = await cRes.json();
      setSpecialties(c.specialties ?? []);
    }
  }, [authFetch]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  const editDoctor = (d: DoctorRow) => {
    setDocForm({
      id: d.id,
      specialtyId: String(d.specialty_id),
      displayNameEn: d.display_name_en,
      displayNameAr: d.display_name_ar,
      titleEn: d.title_en || '',
      titleAr: d.title_ar || '',
      qualificationsEn: d.qualifications_en || '',
      qualificationsAr: d.qualifications_ar || '',
      languagesSpoken: d.languages_spoken || 'Arabic, English',
      licenseNumber: d.license_number || '',
      consultationFeeEgp: String(Math.round(d.consultation_fee_piastres / 100)),
      slotDurationMinutes: String(d.slot_duration_minutes),
      isVerifiedProfile: d.is_verified_profile === 1,
      isPubliclyListed: d.is_publicly_listed === 1,
      isActive: d.is_active === 1,
    });
  };

  const saveDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/portal/doctors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upsert_doctor',
        id: docForm.id,
        specialtyId: Number(docForm.specialtyId),
        displayNameEn: docForm.displayNameEn,
        displayNameAr: docForm.displayNameAr,
        titleEn: docForm.titleEn || undefined,
        titleAr: docForm.titleAr || undefined,
        qualificationsEn: docForm.qualificationsEn || undefined,
        qualificationsAr: docForm.qualificationsAr || undefined,
        languagesSpoken: docForm.languagesSpoken,
        licenseNumber: docForm.licenseNumber || undefined,
        consultationFeePiastres: Math.round(Number(docForm.consultationFeeEgp || 0) * 100),
        slotDurationMinutes: Number(docForm.slotDurationMinutes || 30),
        isVerifiedProfile: docForm.isVerifiedProfile,
        isPubliclyListed: docForm.isPubliclyListed,
        isActive: docForm.isActive,
      }),
    });
    if (res.ok) {
      setMsg(locale === 'ar' ? 'تم حفظ بيانات الطبيب بنجاح.' : 'Doctor profile saved.');
      setDocForm({
        id: undefined,
        specialtyId: '',
        displayNameEn: '',
        displayNameAr: '',
        titleEn: '',
        titleAr: '',
        qualificationsEn: '',
        qualificationsAr: '',
        languagesSpoken: 'Arabic, English',
        licenseNumber: '',
        consultationFeeEgp: '0',
        slotDurationMinutes: '30',
        isVerifiedProfile: false,
        isPubliclyListed: true,
        isActive: true,
      });
      loadData();
    }
  };

  const saveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/portal/doctors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'set_schedule',
        doctorId: Number(shiftForm.doctorId),
        dayOfWeek: Number(shiftForm.dayOfWeek),
        startTime: shiftForm.startTime,
        endTime: shiftForm.endTime,
        slotDurationMinutes: Number(shiftForm.slotDurationMinutes),
        isActive: shiftForm.isActive,
      }),
    });
    if (res.ok) {
      setMsg(locale === 'ar' ? 'تم تحديث جدول العمل.' : 'Shift saved.');
      loadData();
    }
  };

  const saveLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/portal/doctors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_leave',
        doctorId: Number(leaveForm.doctorId),
        startDate: leaveForm.startDate,
        endDate: leaveForm.endDate,
        reason: leaveForm.reason || undefined,
      }),
    });
    if (res.ok) {
      setMsg(locale === 'ar' ? 'تم تسجيل الإجازة.' : 'Leave added.');
      setLeaveForm({ doctorId: '', startDate: '', endDate: '', reason: '' });
      loadData();
    }
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{msg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Directory & Schedules */}
        <div className={`${canManage ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-4`}>
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="font-bold text-[#441A8D] flex items-center gap-2 text-sm">
              <Stethoscope className="w-4 h-4" />
              <span>{locale === 'ar' ? 'الأطباء والعيادات المسجلة' : 'Clinicians & Duty Clinics'}</span>
            </h3>
            <div className="space-y-3">
              {doctors.map((d) => {
                const docShifts = schedules.filter((s) => s.doctor_id === d.id && s.is_active === 1);
                const docLeaves = leaves.filter((l) => l.doctor_id === d.id);
                return (
                  <div key={d.id} className="rounded-xl border border-slate-200 p-4 text-xs space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900 text-sm">
                          {locale === 'ar' ? d.display_name_ar : d.display_name_en}
                        </p>
                        <p className="text-[#441A8D] font-semibold">
                          {locale === 'ar' ? d.specialty_ar : d.specialty_en} ·{' '}
                          {d.is_verified_profile ? 'Verified Profile' : 'Unverified Duty Slot'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums font-bold">
                          {d.consultation_fee_piastres > 0 ? `${(d.consultation_fee_piastres / 100).toFixed(0)} EGP` : 'Fee pending'}
                        </span>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => editDoctor(d)}
                            className="px-2.5 py-1 rounded-lg border border-[#DCD1EE] text-[#441A8D] font-bold cursor-pointer"
                          >
                            {locale === 'ar' ? 'تعديل' : 'Edit'}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {docShifts.map((s) => (
                        <span key={s.id} className="px-2 py-0.5 rounded bg-slate-100 font-mono">
                          {DAYS[s.day_of_week]} {s.start_time}-{s.end_time}
                        </span>
                      ))}
                      {docLeaves.map((l) => (
                        <span key={l.id} className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-mono">
                          Leave: {l.start_date} → {l.end_date}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Management Forms */}
        {canManage && (
          <div className="lg:col-span-5 space-y-4">
            <form onSubmit={saveDoctor} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
              <h3 className="font-bold text-[#441A8D] text-sm">
                {docForm.id
                  ? locale === 'ar'
                    ? 'تحديث بيانات الطبيب'
                    : 'Update Clinician Profile'
                  : locale === 'ar'
                  ? 'إضافة طبيب معتمد'
                  : 'Add Verified Clinician'}
              </h3>
              <select
                required
                value={docForm.specialtyId}
                onChange={(e) => setDocForm({ ...docForm, specialtyId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
              >
                <option value="">{locale === 'ar' ? 'اختر التخصص *' : 'Select Specialty *'}</option>
                {specialties.map((s) => (
                  <option key={s.id} value={s.id}>
                    {locale === 'ar' ? s.name_ar : s.name_en}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Name (EN) *"
                  value={docForm.displayNameEn}
                  onChange={(e) => setDocForm({ ...docForm, displayNameEn: e.target.value })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="text"
                  required
                  placeholder="الاسم (عربي) *"
                  value={docForm.displayNameAr}
                  onChange={(e) => setDocForm({ ...docForm, displayNameAr: e.target.value })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="Title (EN)"
                  value={docForm.titleEn}
                  onChange={(e) => setDocForm({ ...docForm, titleEn: e.target.value })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="المسمى الوظيفي"
                  value={docForm.titleAr}
                  onChange={(e) => setDocForm({ ...docForm, titleAr: e.target.value })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="License No."
                  value={docForm.licenseNumber}
                  onChange={(e) => setDocForm({ ...docForm, licenseNumber: e.target.value })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Fee (EGP)"
                  value={docForm.consultationFeeEgp}
                  onChange={(e) => setDocForm({ ...docForm, consultationFeeEgp: e.target.value })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <input
                type="text"
                placeholder="Verified Qualifications (EN)"
                value={docForm.qualificationsEn}
                onChange={(e) => setDocForm({ ...docForm, qualificationsEn: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <label className="flex items-center gap-2 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={docForm.isVerifiedProfile}
                  onChange={(e) => setDocForm({ ...docForm, isVerifiedProfile: e.target.checked })}
                />
                <span>{locale === 'ar' ? 'اعتماد الملف الطبي للعرض العام' : 'Verified Clinician Profile (Publicly Confirmed)'}</span>
              </label>
              <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
                {locale === 'ar' ? 'حفظ الطبيب' : 'Save Clinician'}
              </button>
            </form>

            <form onSubmit={saveShift} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5 text-xs">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#206EB6]" />
                <span>{locale === 'ar' ? 'تحديد مواعيد العمل الأسبوعية' : 'Set Weekly Shift'}</span>
              </h4>
              <select
                required
                value={shiftForm.doctorId}
                onChange={(e) => setShiftForm({ ...shiftForm, doctorId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
              >
                <option value="">Select Clinician...</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.display_name_en}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={shiftForm.dayOfWeek}
                  onChange={(e) => setShiftForm({ ...shiftForm, dayOfWeek: e.target.value })}
                  className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
                >
                  {DAYS.map((day, idx) => (
                    <option key={day} value={idx}>
                      {day}
                    </option>
                  ))}
                </select>
                <input
                  type="time"
                  value={shiftForm.startTime}
                  onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                  className="rounded-xl border border-slate-200 px-2 py-2"
                />
                <input
                  type="time"
                  value={shiftForm.endTime}
                  onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                  className="rounded-xl border border-slate-200 px-2 py-2"
                />
              </div>
              <button type="submit" className="w-full rounded-xl bg-[#206EB6] text-white font-bold py-2 cursor-pointer">
                {locale === 'ar' ? 'حفظ الوردية' : 'Save Shift'}
              </button>
            </form>

            <form onSubmit={saveLeave} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5 text-xs">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                <CalendarOff className="w-4 h-4 text-amber-600" />
                <span>{locale === 'ar' ? 'تسجيل إجازة / عطلة' : 'Record Leave / Holiday'}</span>
              </h4>
              <select
                required
                value={leaveForm.doctorId}
                onChange={(e) => setLeaveForm({ ...leaveForm, doctorId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
              >
                <option value="">Select Clinician...</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.display_name_en}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  required
                  value={leaveForm.startDate}
                  onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                  className="rounded-xl border border-slate-200 px-2.5 py-2"
                />
                <input
                  type="date"
                  required
                  value={leaveForm.endDate}
                  onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                  className="rounded-xl border border-slate-200 px-2.5 py-2"
                />
              </div>
              <input
                type="text"
                placeholder="Reason"
                value={leaveForm.reason}
                onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <button type="submit" className="w-full rounded-xl border border-slate-300 text-slate-800 font-bold py-2 cursor-pointer">
                {locale === 'ar' ? 'حفظ الإجازة' : 'Add Leave'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
