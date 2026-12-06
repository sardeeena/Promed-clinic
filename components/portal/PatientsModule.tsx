'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileUp,
  Globe,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';
import { DirectionalChevron, INTERACTIVE_ITEM_CLASS } from '@/components/InteractiveCard';

interface PatientRow {
  id: string;
  patient_number: string;
  full_name: string;
  full_name_ar: string | null;
  date_of_birth: string | null;
  gender: string;
  phone: string;
  email: string | null;
  nationality: string;
  preferred_language: 'ar' | 'en';
  is_international: boolean;
  created_at: string;
}

interface PatientDetailPayload {
  patient: PatientRow & {
    national_id_or_passport: string | null;
    address: string | null;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
    notes: string | null;
  };
  appointments: Array<{
    id: string;
    reference_code: string;
    appointment_date: string;
    start_time: string;
    status: string;
    specialty_en: string;
    specialty_ar: string;
    doctor_en: string;
    doctor_ar: string;
  }>;
  medicalHistory: {
    blood_type: string | null;
    allergies: string;
    chronic_conditions: string;
    current_medications: string;
    past_surgeries: string;
    family_history: string;
  } | null;
  encounters: Array<{
    id: string;
    encounter_date: string;
    chief_complaint: string;
    status: string;
    doctor_en: string;
    doctor_ar: string;
  }>;
  invoices: Array<{
    id: string;
    invoice_number: string;
    total_piastres: number;
    paid_piastres: number;
    currency: string;
    status: string;
  }>;
  policies: Array<{
    id: string;
    policy_number: string;
    provider_name: string;
    provider_approval_status: string;
    coverage_verified: boolean;
  }>;
  attachments: Array<{
    id: string;
    category: string;
    original_filename: string;
    mime_type: string;
    size_bytes: number;
    created_at: string;
  }>;
  canSeeEmr: boolean;
}

export function PatientsModule() {
  const { locale } = useI18n();
  const { authFetch, user } = useAuth();

  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [search, setSearch] = useState('');
  const [intlOnly, setIntlOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PatientDetailPayload | null>(null);
  const [detailErr, setDetailErr] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    fullName: '',
    fullNameAr: '',
    dateOfBirth: '',
    gender: 'unspecified' as 'male' | 'female' | 'unspecified',
    phone: '',
    email: '',
    nationalIdOrPassport: '',
    address: '',
    nationality: 'Egyptian',
    preferredLanguage: 'ar' as 'ar' | 'en',
    emergencyContactName: '',
    emergencyContactPhone: '',
    isInternational: false,
    notes: '',
  });
  const [duplicateMatches, setDuplicateMatches] = useState<Array<{ id: string; patient_number: string; full_name: string; phone: string }>>([]);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  const [historyForm, setHistoryForm] = useState({
    bloodType: '',
    allergies: '',
    chronicConditions: '',
    currentMedications: '',
    pastSurgeries: '',
    familyHistory: '',
  });
  const [uploadCategory, setUploadCategory] = useState('clinical_report');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const perms = new Set(user?.permissions ?? []);
  const isAdmin = user?.role_code === 'super_admin';
  const canWritePatients = isAdmin || perms.has('patients:write');
  const canWriteEmr = isAdmin || perms.has('emr:write');
  const canUpload = isAdmin || perms.has('attachments:write');

  const loadPatients = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (intlOnly) qs.set('international', '1');
      const res = await authFetch(`/api/portal/patients?${qs.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setPatients(d.patients ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch, search, intlOnly]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadPatients();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadPatients]);

  const loadPatientDetail = useCallback(
    async (id: string) => {
      setSelectedId(id);
      setDetailErr(null);
      setUploadStatus(null);
      const res = await authFetch(`/api/portal/patients/${id}`);
      const d = await res.json();
      if (!res.ok) {
        setDetailErr(d.error || 'Could not load patient record');
        setDetail(null);
        return;
      }
      setDetail(d);
      if (d.medicalHistory) {
        setHistoryForm({
          bloodType: d.medicalHistory.blood_type || '',
          allergies: d.medicalHistory.allergies || '',
          chronicConditions: d.medicalHistory.chronic_conditions || '',
          currentMedications: d.medicalHistory.current_medications || '',
          pastSurgeries: d.medicalHistory.past_surgeries || '',
          familyHistory: d.medicalHistory.family_history || '',
        });
      }
    },
    [authFetch]
  );

  const submitCreatePatient = async (allowDuplicate = false) => {
    setFormErr(null);
    setFormMsg(null);
    const res = await authFetch('/api/portal/patients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...createForm,
        confirmAllowDuplicate: allowDuplicate,
      }),
    });
    const d = await res.json();
    if (res.status === 409 && d.duplicateMatches) {
      setDuplicateMatches(d.duplicateMatches);
      setFormErr(d.error);
      return;
    }
    if (!res.ok) {
      setFormErr(d.error || 'Could not register patient');
      return;
    }
    setDuplicateMatches([]);
    setFormMsg(
      locale === 'ar'
        ? `تم تسجيل المريض بنجاح (${d.patient.patient_number})`
        : `Registered patient ${d.patient.patient_number}`
    );
    setShowCreate(false);
    setCreateForm({
      fullName: '',
      fullNameAr: '',
      dateOfBirth: '',
      gender: 'unspecified',
      phone: '',
      email: '',
      nationalIdOrPassport: '',
      address: '',
      nationality: 'Egyptian',
      preferredLanguage: 'ar',
      emergencyContactName: '',
      emergencyContactPhone: '',
      isInternational: false,
      notes: '',
    });
    await loadPatients();
    if (d.patient?.id) loadPatientDetail(d.patient.id);
  };

  const saveMedicalHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    const res = await authFetch(`/api/portal/patients/${selectedId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ medicalHistory: historyForm }),
    });
    if (res.ok) {
      setUploadStatus(locale === 'ar' ? 'تم تحديث التاريخ المرضي والحساسية.' : 'Medical history saved.');
      loadPatientDetail(selectedId);
    }
  };

  const handleUploadAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !uploadFile) return;
    setUploadStatus(null);
    const fd = new FormData();
    fd.append('file', uploadFile);
    fd.append('patientId', String(selectedId));
    fd.append('category', uploadCategory);
    const res = await authFetch('/api/attachments', {
      method: 'POST',
      body: fd,
    });
    const d = await res.json();
    if (!res.ok) {
      setUploadStatus(d.error || 'Upload failed');
      return;
    }
    setUploadFile(null);
    setUploadStatus(
      locale === 'ar' ? `تم رفع الملف (${d.originalFilename})` : `Uploaded ${d.originalFilename}`
    );
    loadPatientDetail(selectedId);
  };

  const downloadAttachment = async (attachmentId: string, filename: string) => {
    const res = await authFetch(`/api/attachments/${attachmentId}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Search + Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                locale === 'ar' ? 'ابحث بالاسم، رقم الملف، الهاتف...' : 'Search name, PRM-P-ID, phone, email...'
              }
              className="w-full rounded-xl border border-slate-200 ps-9 pe-3 py-2 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => setIntlOnly(!intlOnly)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
              intlOnly
                ? 'bg-[#441A8D] text-white border-[#441A8D]'
                : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'المرضى الدوليون فقط' : 'International Only'}</span>
          </button>
        </div>

        {canWritePatients && (
          <button
            type="button"
            onClick={() => {
              setShowCreate(!showCreate);
              setFormErr(null);
              setDuplicateMatches([]);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#650B96] hover:bg-[#441A8D] text-white text-xs font-bold cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>{locale === 'ar' ? 'تسجيل مريض جديد' : 'Register Patient'}</span>
          </button>
        )}
      </div>

      {formMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3 text-xs font-semibold">
          {formMsg}
        </div>
      )}

      {/* Create Patient Form */}
      {showCreate && canWritePatients && (
        <div className="bg-white rounded-2xl border border-[#DCD1EE] p-5 space-y-4">
          <h3 className="font-bold text-[#441A8D] text-sm">
            {locale === 'ar' ? 'ملف مريض جديد' : 'New Patient Registration'}
          </h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCreatePatient(false);
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
          >
            <input
              type="text"
              required
              placeholder={locale === 'ar' ? 'الاسم الكامل (إنجليزي/رسمي) *' : 'Full Name *'}
              value={createForm.fullName}
              onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2"
            />
            <input
              type="text"
              placeholder={locale === 'ar' ? 'الاسم بالعربية' : 'Full Name (Arabic)'}
              value={createForm.fullNameAr}
              onChange={(e) => setCreateForm({ ...createForm, fullNameAr: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2"
            />
            <input
              type="tel"
              required
              placeholder={locale === 'ar' ? 'رقم الهاتف *' : 'Phone Number *'}
              value={createForm.phone}
              onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2"
            />
            <input
              type="email"
              placeholder={locale === 'ar' ? 'البريد الإلكتروني' : 'Email'}
              value={createForm.email}
              onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2"
            />
            <input
              type="date"
              value={createForm.dateOfBirth}
              onChange={(e) => setCreateForm({ ...createForm, dateOfBirth: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2"
            />
            <select
              value={createForm.gender}
              onChange={(e) =>
                setCreateForm({
                  ...createForm,
                  gender: e.target.value as 'male' | 'female' | 'unspecified',
                })
              }
              className="rounded-xl border border-slate-200 px-3 py-2 bg-white"
            >
              <option value="unspecified">{locale === 'ar' ? 'النوع: غير محدد' : 'Gender: Unspecified'}</option>
              <option value="female">{locale === 'ar' ? 'أنثى' : 'Female'}</option>
              <option value="male">{locale === 'ar' ? 'ذكر' : 'Male'}</option>
            </select>
            <input
              type="text"
              placeholder={locale === 'ar' ? 'الرقم القومي / جواز السفر' : 'National ID / Passport'}
              value={createForm.nationalIdOrPassport}
              onChange={(e) => setCreateForm({ ...createForm, nationalIdOrPassport: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2"
            />
            <input
              type="text"
              placeholder={locale === 'ar' ? 'الجنسية' : 'Nationality'}
              value={createForm.nationality}
              onChange={(e) => setCreateForm({ ...createForm, nationality: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2"
            />
            <input
              type="text"
              placeholder={locale === 'ar' ? 'العنوان / الفندق بالغردقة' : 'Address / Hurghada Hotel'}
              value={createForm.address}
              onChange={(e) => setCreateForm({ ...createForm, address: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2 sm:col-span-2"
            />
            <input
              type="text"
              placeholder={locale === 'ar' ? 'جهة اتصال للطوارئ' : 'Emergency Contact Name'}
              value={createForm.emergencyContactName}
              onChange={(e) => setCreateForm({ ...createForm, emergencyContactName: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2"
            />
            <input
              type="tel"
              placeholder={locale === 'ar' ? 'هاتف الطوارئ' : 'Emergency Contact Phone'}
              value={createForm.emergencyContactPhone}
              onChange={(e) => setCreateForm({ ...createForm, emergencyContactPhone: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2"
            />

            <label className="flex items-center gap-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={createForm.isInternational}
                onChange={(e) => setCreateForm({ ...createForm, isInternational: e.target.checked })}
              />
              <span>{locale === 'ar' ? 'مريض دولي / سائح' : 'International Patient / Visitor'}</span>
            </label>

            <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#441A8D] text-white font-bold cursor-pointer"
              >
                {locale === 'ar' ? 'حفظ المريض' : 'Save Patient'}
              </button>
            </div>
          </form>

          {formErr && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs space-y-2">
              <p className="font-bold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                <span>{formErr}</span>
              </p>
              {duplicateMatches.length > 0 && (
                <div className="space-y-1">
                  <ul className="list-disc ps-4 space-y-1 font-mono text-amber-800">
                    {duplicateMatches.map((m) => (
                      <li key={m.id}>
                        {m.patient_number} — {m.full_name} ({m.phone})
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => submitCreatePatient(true)}
                    className="mt-1 px-3 py-1.5 rounded-lg bg-amber-700 text-white font-bold cursor-pointer"
                  >
                    {locale === 'ar' ? 'تأكيد الإنشاء رغم التشابه' : 'Confirm & Create Separate File'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* List + Detail Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <Users className="w-4 h-4 text-[#441A8D]" />
            <span>
              {locale === 'ar' ? 'سجل المرضى' : 'Patient Directory'} ({patients.length})
            </span>
          </h3>
          {loading ? (
            <p className="text-xs text-slate-500 py-6 text-center">Loading...</p>
          ) : patients.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {locale === 'ar' ? 'لا توجد ملفات مطابقة.' : 'No matching patients.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-[600px] overflow-y-auto p-0.5">
              {patients.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={selectedId === p.id}
                  onClick={() => loadPatientDetail(p.id)}
                  className={`group w-full text-start p-3.5 flex items-center justify-between gap-3 ${INTERACTIVE_ITEM_CLASS} ${
                    selectedId === p.id
                      ? '!bg-[#F4F1FA] !border-[#441A8D] ring-1 ring-[#441A8D]/30'
                      : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#441A8D]">
                        {p.patient_number}
                      </span>
                      {Boolean(p.is_international) && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-[#206EB6]">
                          INTL
                        </span>
                      )}
                    </div>
                    <p className="font-bold text-xs text-slate-900 group-hover:text-[#441A8D] mt-0.5 truncate">
                      {locale === 'ar' && p.full_name_ar ? p.full_name_ar : p.full_name}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums truncate">
                      {p.phone} · {p.nationality}
                    </p>
                  </div>
                  <DirectionalChevron
                    locale={locale}
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      selectedId === p.id ? 'text-[#441A8D]' : 'text-slate-400 group-hover:text-[#441A8D]'
                    }`}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5">
          {!selectedId ? (
            <p className="text-xs text-slate-500 py-16 text-center">
              {locale === 'ar' ? 'اختر ملف مريض لعرض التفاصيل والمرفقات.' : 'Select a patient file to view details, appointments, and private attachments.'}
            </p>
          ) : detailErr ? (
            <p className="text-xs text-red-700 bg-red-50 p-3 rounded-xl">{detailErr}</p>
          ) : !detail ? (
            <p className="text-xs text-slate-500 py-12 text-center">Loading file...</p>
          ) : (
            <div className="space-y-5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <span className="font-mono font-bold text-[#441A8D]">{detail.patient.patient_number}</span>
                  <h3 className="text-base font-extrabold text-slate-900 mt-0.5">{detail.patient.full_name}</h3>
                  <p className="text-slate-600 tabular-nums">
                    {detail.patient.phone} {detail.patient.email ? `· ${detail.patient.email}` : ''} ·{' '}
                    {detail.patient.nationality}
                  </p>
                </div>
                <div className="text-end text-slate-500">
                  <p>{detail.patient.national_id_or_passport || 'No ID/Passport'}</p>
                  <p>{detail.patient.address || ''}</p>
                </div>
              </div>

              {/* Clinical Medical History (clinicians only) */}
              {detail.canSeeEmr && (
                <form onSubmit={saveMedicalHistory} className="bg-[#F4F1FA]/60 border border-[#DCD1EE] rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-[#441A8D]">
                      {locale === 'ar' ? 'التاريخ الطبي والحساسية' : 'Allergies & Clinical History'}
                    </h4>
                    {canWriteEmr && (
                      <button
                        type="submit"
                        className="px-3 py-1 rounded-lg bg-[#441A8D] text-white font-bold cursor-pointer"
                      >
                        {locale === 'ar' ? 'حفظ التاريخ' : 'Save History'}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      readOnly={!canWriteEmr}
                      placeholder={locale === 'ar' ? 'فصيلة الدم' : 'Blood Type'}
                      value={historyForm.bloodType}
                      onChange={(e) => setHistoryForm({ ...historyForm, bloodType: e.target.value })}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 bg-white"
                    />
                    <input
                      type="text"
                      readOnly={!canWriteEmr}
                      placeholder={locale === 'ar' ? 'الحساسية الدوائية/الغذائية' : 'Allergies'}
                      value={historyForm.allergies}
                      onChange={(e) => setHistoryForm({ ...historyForm, allergies: e.target.value })}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 bg-white"
                    />
                    <input
                      type="text"
                      readOnly={!canWriteEmr}
                      placeholder={locale === 'ar' ? 'الأمراض المزمنة' : 'Chronic Conditions'}
                      value={historyForm.chronicConditions}
                      onChange={(e) => setHistoryForm({ ...historyForm, chronicConditions: e.target.value })}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 bg-white"
                    />
                    <input
                      type="text"
                      readOnly={!canWriteEmr}
                      placeholder={locale === 'ar' ? 'الأدوية الحالية' : 'Current Medications'}
                      value={historyForm.currentMedications}
                      onChange={(e) => setHistoryForm({ ...historyForm, currentMedications: e.target.value })}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 bg-white"
                    />
                  </div>
                </form>
              )}

              {/* Private Attachments */}
              <div className="space-y-2.5">
                <h4 className="font-bold text-slate-900">
                  {locale === 'ar' ? 'المرفقات الطبية والهويات (مشفرة/خاصة)' : 'Private Medical & Identity Attachments'}
                </h4>
                {canUpload && (
                  <form onSubmit={handleUploadAttachment} className="flex flex-wrap items-center gap-2">
                    <select
                      value={uploadCategory}
                      onChange={(e) => setUploadCategory(e.target.value)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 bg-white"
                    >
                      <option value="clinical_report">Clinical Report</option>
                      <option value="lab_result">Lab Result</option>
                      <option value="imaging">Imaging / Radiology</option>
                      <option value="insurance_card">Insurance Card</option>
                      <option value="passport_id">Passport / ID</option>
                      <option value="gop_document">GOP Document</option>
                    </select>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                      className="text-xs"
                    />
                    <button
                      type="submit"
                      disabled={!uploadFile}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#206EB6] disabled:opacity-50 text-white font-bold cursor-pointer"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      <span>{locale === 'ar' ? 'رفع' : 'Upload'}</span>
                    </button>
                  </form>
                )}
                {uploadStatus && <p className="text-emerald-700 font-semibold">{uploadStatus}</p>}
                {detail.attachments.length === 0 ? (
                  <p className="text-slate-400">{locale === 'ar' ? 'لا توجد مرفقات.' : 'No attachments uploaded.'}</p>
                ) : (
                  <div className="space-y-1.5">
                    {detail.attachments.map((att) => (
                      <div key={att.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                        <div>
                          <span className="font-bold text-slate-800">{att.original_filename}</span>
                          <span className="ms-2 text-[11px] font-mono text-slate-500">
                            {att.category} · {Math.round(att.size_bytes / 1024)} KB
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => downloadAttachment(att.id, att.original_filename)}
                          className="inline-flex items-center gap-1 text-[#441A8D] font-bold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{locale === 'ar' ? 'تنزيل' : 'Download'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Appointments & Invoices */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                  <h4 className="font-bold text-slate-900">
                    {locale === 'ar' ? 'المواعيد' : 'Appointments'} ({detail.appointments.length})
                  </h4>
                  {detail.appointments.slice(0, 5).map((a) => (
                    <div key={a.id} className="flex justify-between text-[11px] border-b border-slate-100 pb-1">
                      <span>
                        {a.appointment_date} {a.start_time} · {locale === 'ar' ? a.specialty_ar : a.specialty_en}
                      </span>
                      <span className="font-bold uppercase">{a.status}</span>
                    </div>
                  ))}
                </div>
                <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                  <h4 className="font-bold text-slate-900">
                    {locale === 'ar' ? 'الفواتير والتأمين' : 'Invoices & Policies'}
                  </h4>
                  {detail.policies.map((pol) => (
                    <p key={pol.id} className="text-[11px] text-[#206EB6] font-semibold">
                      Policy {pol.policy_number} ({pol.provider_name}) · {pol.coverage_verified ? 'Verified' : 'Unverified'}
                    </p>
                  ))}
                  {detail.invoices.slice(0, 5).map((inv) => (
                    <div key={inv.id} className="flex justify-between text-[11px] tabular-nums">
                      <span className="font-mono">{inv.invoice_number}</span>
                      <span>
                        {(inv.total_piastres / 100).toFixed(2)} {inv.currency} ({inv.status})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
