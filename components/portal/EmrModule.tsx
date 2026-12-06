'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FileHeart, FlaskConical, Pill, Plus, Printer } from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';

interface EncounterRow {
  id: string;
  patient_id: string;
  doctor_id: string;
  patient_name: string;
  patient_number: string;
  doctor_en: string;
  doctor_ar: string;
  encounter_date: string;
  chief_complaint: string;
  clinical_notes: string;
  examination_findings: string;
  treatment_plan: string;
  status: string;
  diagnoses: Array<{ id: string; icd_code: string | null; description: string; diagnosis_type: string }>;
  addenda: Array<{ id: string; author_name: string; reason: string; addendum_text: string; created_at: string }>;
}

interface PrescriptionRow {
  id: string;
  prescription_number: string;
  patient_name: string;
  doctor_en: string;
  doctor_ar: string;
  license_number: string | null;
  issued_at: string;
  notes: string | null;
  items: Array<{ id: string; medication_name: string; dosage: string; frequency: string; duration: string; instructions: string | null }>;
}

interface LabOrderRow {
  id: string;
  order_number: string;
  patient_name: string;
  doctor_en: string;
  test_name: string;
  priority: string;
  status: string;
  ordered_at: string;
  result_summary: string | null;
  reference_range: string | null;
  abnormal_flag: boolean | null;
}

export function EmrModule() {
  const { locale } = useI18n();
  const { authFetch, user } = useAuth();

  const [tab, setTab] = useState<'encounters' | 'prescriptions' | 'lab'>('encounters');
  const [encounters, setEncounters] = useState<EncounterRow[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRow[]>([]);
  const [labOrders, setLabOrders] = useState<LabOrderRow[]>([]);
  const [patients, setPatients] = useState<Array<{ id: string; patient_number: string; full_name: string }>>([]);
  const [doctors, setDoctors] = useState<Array<{ id: string; display_name_en: string; display_name_ar: string }>>([]);

  const [filterPatientId, setFilterPatientId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [printRx, setPrintRx] = useState<PrescriptionRow | null>(null);

  const [encForm, setEncForm] = useState({
    patientId: '',
    doctorId: '',
    chiefComplaint: '',
    clinicalNotes: '',
    examinationFindings: '',
    treatmentPlan: '',
    diagIcd: '',
    diagDesc: '',
    signNow: true,
  });

  const [addendumForm, setAddendumForm] = useState({
    encounterId: '',
    reason: '',
    addendumText: '',
  });

  const [rxForm, setRxForm] = useState({
    encounterId: '',
    patientId: '',
    doctorId: '',
    notes: '',
    medicationName: '',
    dosage: '',
    frequency: '',
    duration: '',
  });

  const [labOrderForm, setLabOrderForm] = useState({
    patientId: '',
    doctorId: '',
    testName: '',
    priority: 'routine' as 'routine' | 'urgent' | 'stat',
    clinicalIndication: '',
  });

  const [labResultForm, setLabResultForm] = useState({
    labOrderId: '',
    resultSummary: '',
    referenceRange: '',
    abnormalFlag: false,
  });

  const perms = new Set(user?.permissions ?? []);
  const isAdmin = user?.role_code === 'super_admin';
  const canWriteEmr = isAdmin || perms.has('emr:write');
  const canPrescribe = isAdmin || perms.has('prescriptions:write');
  const canOrderLab = isAdmin || perms.has('lab:order');
  const canWriteLabResult = isAdmin || perms.has('lab:results_write');

  const loadAll = useCallback(async () => {
    const qs = filterPatientId ? `?patientId=${filterPatientId}` : '';
    const [eRes, pRes, cRes] = await Promise.all([
      authFetch(`/api/portal/emr${qs}`),
      authFetch('/api/portal/patients'),
      fetch('/api/public/clinic'),
    ]);
    if (eRes.ok) {
      const d = await eRes.json();
      setEncounters(d.encounters ?? []);
      setPrescriptions(d.prescriptions ?? []);
      setLabOrders(d.labOrders ?? []);
    }
    if (pRes.ok) {
      const pData = await pRes.json();
      setPatients(pData.patients ?? []);
    }
    if (cRes.ok) {
      const cData = await cRes.json();
      const docs = cData.doctors ?? [];
      setDoctors(docs);
      const defaultDocId = String(user?.doctor_id || docs[0]?.id || '');
      setEncForm((prev) => (prev.doctorId ? prev : { ...prev, doctorId: defaultDocId }));
      setRxForm((prev) => (prev.doctorId ? prev : { ...prev, doctorId: defaultDocId }));
      setLabOrderForm((prev) => (prev.doctorId ? prev : { ...prev, doctorId: defaultDocId }));
    }
  }, [authFetch, filterPatientId, user?.doctor_id]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAll]);

  const submitEncounter = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const res = await authFetch('/api/portal/emr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_encounter',
        patientId: encForm.patientId,
        doctorId: encForm.doctorId,
        chiefComplaint: encForm.chiefComplaint,
        clinicalNotes: encForm.clinicalNotes,
        examinationFindings: encForm.examinationFindings,
        treatmentPlan: encForm.treatmentPlan,
        signNow: encForm.signNow,
        diagnoses: encForm.diagDesc.trim()
          ? [{ icdCode: encForm.diagIcd || undefined, description: encForm.diagDesc, diagnosisType: 'primary' }]
          : [],
      }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Failed to save encounter');
    else {
      setMsg(`Saved encounter #${String(d.encounterId).slice(0, 8)}`);
      setEncForm((prev) => ({
        ...prev,
        chiefComplaint: '',
        clinicalNotes: '',
        examinationFindings: '',
        treatmentPlan: '',
        diagIcd: '',
        diagDesc: '',
      }));
      loadAll();
    }
  };

  const submitAddendum = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/emr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_addendum',
        encounterId: addendumForm.encounterId,
        reason: addendumForm.reason,
        addendumText: addendumForm.addendumText,
      }),
    });
    if (!res.ok) setErr((await res.json()).error || 'Failed to append addendum');
    else {
      setMsg('Clinical addendum appended.');
      setAddendumForm({ encounterId: '', reason: '', addendumText: '' });
      loadAll();
    }
  };

  const submitPrescription = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/emr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_prescription',
        encounterId: rxForm.encounterId,
        patientId: rxForm.patientId,
        doctorId: rxForm.doctorId,
        notes: rxForm.notes,
        items: [
          {
            medicationName: rxForm.medicationName,
            dosage: rxForm.dosage,
            frequency: rxForm.frequency,
            duration: rxForm.duration,
          },
        ],
      }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Failed to issue prescription');
    else {
      setMsg(`Issued ${d.prescriptionNumber}`);
      setRxForm((prev) => ({ ...prev, medicationName: '', dosage: '', frequency: '', duration: '', notes: '' }));
      loadAll();
    }
  };

  const submitLabOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/emr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_lab_order',
        patientId: labOrderForm.patientId,
        doctorId: labOrderForm.doctorId,
        testName: labOrderForm.testName,
        priority: labOrderForm.priority,
        clinicalIndication: labOrderForm.clinicalIndication,
      }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Failed to order lab test');
    else {
      setMsg(`Ordered ${d.orderNumber}`);
      setLabOrderForm((prev) => ({ ...prev, testName: '', clinicalIndication: '' }));
      loadAll();
    }
  };

  const submitLabResult = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/emr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'record_lab_result',
        labOrderId: labResultForm.labOrderId,
        resultSummary: labResultForm.resultSummary,
        referenceRange: labResultForm.referenceRange,
        abnormalFlag: labResultForm.abnormalFlag,
        markReviewedByDoctorId: user?.doctor_id ?? undefined,
      }),
    });
    if (!res.ok) setErr((await res.json()).error || 'Failed to record lab result');
    else {
      setMsg('Lab result recorded.');
      setLabResultForm({ labOrderId: '', resultSummary: '', referenceRange: '', abnormalFlag: false });
      loadAll();
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation + Patient Filter */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('encounters')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'encounters' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <FileHeart className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'الزيارات والتشخيص' : 'Encounters & Diagnoses'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('prescriptions')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'prescriptions' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <Pill className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'الروشتات الطبية' : 'Prescriptions'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('lab')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'lab' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'المعمل والتحاليل' : 'Laboratory Orders & Results'}</span>
          </button>
        </div>

        <select
          value={filterPatientId}
          onChange={(e) => setFilterPatientId(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs bg-white"
        >
          <option value="">{locale === 'ar' ? 'كل المرضى' : 'All Patients'}</option>
          {patients.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name} ({p.patient_number})
            </option>
          ))}
        </select>
      </div>

      {err && <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs font-semibold">{err}</div>}
      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 rounded-xl text-xs font-semibold">{msg}</div>}

      {tab === 'encounters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canWriteEmr && (
            <div className="lg:col-span-5 space-y-4">
              <form onSubmit={submitEncounter} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
                <h3 className="font-bold text-[#441A8D] flex items-center gap-1.5 text-sm">
                  <Plus className="w-4 h-4" />
                  <span>{locale === 'ar' ? 'توثيق كشف طبي' : 'New Clinical Encounter'}</span>
                </h3>
                <select
                  required
                  value={encForm.patientId}
                  onChange={(e) => setEncForm({ ...encForm, patientId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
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
                  value={encForm.doctorId}
                  onChange={(e) => setEncForm({ ...encForm, doctorId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">{locale === 'ar' ? 'اختر الطبيب...' : 'Select Clinician...'}</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {locale === 'ar' ? d.display_name_ar : d.display_name_en}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder={locale === 'ar' ? 'الشكوى الرئيسية *' : 'Chief Complaint *'}
                  value={encForm.chiefComplaint}
                  onChange={(e) => setEncForm({ ...encForm, chiefComplaint: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <textarea
                  rows={2}
                  placeholder={locale === 'ar' ? 'الفحص والملاحظات السريرية' : 'Examination & Clinical Notes'}
                  value={encForm.clinicalNotes}
                  onChange={(e) => setEncForm({ ...encForm, clinicalNotes: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <textarea
                  rows={2}
                  placeholder={locale === 'ar' ? 'خطة العلاج' : 'Treatment Plan'}
                  value={encForm.treatmentPlan}
                  onChange={(e) => setEncForm({ ...encForm, treatmentPlan: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="ICD-10"
                    value={encForm.diagIcd}
                    onChange={(e) => setEncForm({ ...encForm, diagIcd: e.target.value })}
                    className="rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                  <input
                    type="text"
                    placeholder={locale === 'ar' ? 'التشخيص المعتمد' : 'Primary Diagnosis'}
                    value={encForm.diagDesc}
                    onChange={(e) => setEncForm({ ...encForm, diagDesc: e.target.value })}
                    className="col-span-2 rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                </div>
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={encForm.signNow}
                    onChange={(e) => setEncForm({ ...encForm, signNow: e.target.checked })}
                  />
                  <span>{locale === 'ar' ? 'توقيع واعتماد الزيارة الآن' : 'Sign & Lock Encounter'}</span>
                </label>
                <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
                  {locale === 'ar' ? 'حفظ الزيارة الطبية' : 'Save Encounter'}
                </button>
              </form>

              <form onSubmit={submitAddendum} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5 text-xs">
                <h4 className="font-bold text-slate-900">
                  {locale === 'ar' ? 'إضافة ملحق توثيقي (Addendum)' : 'Append Immutable Clinical Addendum'}
                </h4>
                <select
                  required
                  value={addendumForm.encounterId}
                  onChange={(e) => setAddendumForm({ ...addendumForm, encounterId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">{locale === 'ar' ? 'اختر الزيارة...' : 'Select Encounter...'}</option>
                  {encounters.map((enc) => (
                    <option key={enc.id} value={enc.id}>
                      #{enc.id.slice(0, 8)} · {enc.patient_name} ({enc.chief_complaint})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder={locale === 'ar' ? 'سبب التعديل' : 'Reason for addendum'}
                  value={addendumForm.reason}
                  onChange={(e) => setAddendumForm({ ...addendumForm, reason: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <textarea
                  rows={2}
                  required
                  placeholder={locale === 'ar' ? 'نص الملحق الطبي' : 'Addendum text'}
                  value={addendumForm.addendumText}
                  onChange={(e) => setAddendumForm({ ...addendumForm, addendumText: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <button type="submit" className="w-full rounded-xl border border-[#441A8D] text-[#441A8D] font-bold py-2 cursor-pointer">
                  {locale === 'ar' ? 'إلحاق بالملف' : 'Append Addendum'}
                </button>
              </form>
            </div>
          )}

          <div className={`${canWriteEmr ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}>
            {encounters.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                {locale === 'ar' ? 'لا توجد زيارات طبية مسجلة.' : 'No clinical encounters recorded yet.'}
              </div>
            ) : (
              encounters.map((enc) => (
                <div key={enc.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-[#441A8D]">
                      #{enc.id.slice(0, 8)} · {enc.patient_name} ({enc.patient_number})
                    </p>
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-bold uppercase text-[11px]">{enc.status}</span>
                  </div>
                  <p className="font-semibold text-slate-900">{enc.chief_complaint}</p>
                  {enc.clinical_notes && <p className="text-slate-600">{enc.clinical_notes}</p>}
                  {enc.treatment_plan && (
                    <p className="text-slate-700">
                      <strong>Plan:</strong> {enc.treatment_plan}
                    </p>
                  )}
                  {enc.diagnoses.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {enc.diagnoses.map((d) => (
                        <span key={d.id} className="px-2 py-0.5 rounded bg-[#F4F1FA] text-[#441A8D] font-semibold">
                          {d.icd_code ? `${d.icd_code} — ` : ''}
                          {d.description}
                        </span>
                      ))}
                    </div>
                  )}
                  {enc.addenda.length > 0 && (
                    <div className="border-t border-slate-100 pt-2 space-y-1">
                      {enc.addenda.map((a) => (
                        <p key={a.id} className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded-lg">
                          <strong>Addendum ({a.reason}):</strong> {a.addendum_text} — {a.author_name}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'prescriptions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canPrescribe && (
            <form onSubmit={submitPrescription} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs no-print">
              <h3 className="font-bold text-[#441A8D] text-sm">
                {locale === 'ar' ? 'إصدار روشتة طبية' : 'Issue Prescription'}
              </h3>
              <select
                required
                value={rxForm.encounterId}
                onChange={(e) => {
                  const enc = encounters.find((x) => x.id === e.target.value);
                  setRxForm({
                    ...rxForm,
                    encounterId: e.target.value,
                    patientId: enc ? String(enc.patient_id) : rxForm.patientId,
                  });
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
              >
                <option value="">{locale === 'ar' ? 'اختر الزيارة الطبية...' : 'Select Clinical Encounter...'}</option>
                {encounters.map((enc) => (
                  <option key={enc.id} value={enc.id}>
                    #{enc.id.slice(0, 8)} · {enc.patient_name} — {enc.chief_complaint}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder={locale === 'ar' ? 'اسم الدواء *' : 'Medication Name *'}
                value={rxForm.medicationName}
                onChange={(e) => setRxForm({ ...rxForm, medicationName: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder={locale === 'ar' ? 'الجرعة *' : 'Dosage *'}
                  value={rxForm.dosage}
                  onChange={(e) => setRxForm({ ...rxForm, dosage: e.target.value })}
                  className="rounded-xl border border-slate-200 px-2.5 py-2"
                />
                <input
                  type="text"
                  required
                  placeholder={locale === 'ar' ? 'التكرار *' : 'Frequency *'}
                  value={rxForm.frequency}
                  onChange={(e) => setRxForm({ ...rxForm, frequency: e.target.value })}
                  className="rounded-xl border border-slate-200 px-2.5 py-2"
                />
                <input
                  type="text"
                  required
                  placeholder={locale === 'ar' ? 'المدة *' : 'Duration *'}
                  value={rxForm.duration}
                  onChange={(e) => setRxForm({ ...rxForm, duration: e.target.value })}
                  className="rounded-xl border border-slate-200 px-2.5 py-2"
                />
              </div>
              <input
                type="text"
                placeholder={locale === 'ar' ? 'تعليمات إضافية' : 'Pharmacy / Patient Notes'}
                value={rxForm.notes}
                onChange={(e) => setRxForm({ ...rxForm, notes: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
                {locale === 'ar' ? 'اعتماد وإصدار الروشتة' : 'Issue Prescription'}
              </button>
            </form>
          )}

          <div className={`${canPrescribe ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}>
            {printRx && (
              <div className="bg-white rounded-2xl border-2 border-[#441A8D] p-6 space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <p className="font-extrabold text-[#441A8D] text-base">Promed Clinics — عيادات بروميد التخصصية</p>
                    <p className="text-slate-600">El-Nasr Street, Hurghada, Red Sea, Egypt</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#441A8D] text-white font-bold no-print cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{locale === 'ar' ? 'طباعة' : 'Print'}</span>
                  </button>
                </div>
                <p>
                  <strong>Rx:</strong> {printRx.prescription_number} · <strong>Patient:</strong> {printRx.patient_name}
                </p>
                <p>
                  <strong>Clinician:</strong> {locale === 'ar' ? printRx.doctor_ar : printRx.doctor_en}
                </p>
                <ul className="list-disc ps-5 space-y-1">
                  {printRx.items.map((it) => (
                    <li key={it.id}>
                      <strong>{it.medication_name}</strong> — {it.dosage} · {it.frequency} · {it.duration}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {prescriptions.map((rx) => (
              <div key={rx.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 text-xs no-print">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[#441A8D]">{rx.prescription_number}</span>
                  <button
                    type="button"
                    onClick={() => setPrintRx(rx)}
                    className="inline-flex items-center gap-1 text-[#206EB6] font-bold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{locale === 'ar' ? 'معاينة للطباعة' : 'Print Sheet'}</span>
                  </button>
                </div>
                <p className="font-bold">
                  {rx.patient_name} — {locale === 'ar' ? rx.doctor_ar : rx.doctor_en}
                </p>
                <ul className="list-disc ps-4 space-y-0.5 text-slate-700">
                  {rx.items.map((it) => (
                    <li key={it.id}>
                      {it.medication_name} ({it.dosage}, {it.frequency}, {it.duration})
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'lab' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-4">
            {canOrderLab && (
              <form onSubmit={submitLabOrder} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
                <h3 className="font-bold text-[#441A8D] text-sm">
                  {locale === 'ar' ? 'طلب تحليل معملي' : 'Create Lab Order'}
                </h3>
                <select
                  required
                  value={labOrderForm.patientId}
                  onChange={(e) => setLabOrderForm({ ...labOrderForm, patientId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">{locale === 'ar' ? 'اختر المريض...' : 'Select Patient...'}</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.patient_number})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder={locale === 'ar' ? 'اسم التحليل المطلوب *' : 'Requested Test Name *'}
                  value={labOrderForm.testName}
                  onChange={(e) => setLabOrderForm({ ...labOrderForm, testName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <select
                  value={labOrderForm.priority}
                  onChange={(e) =>
                    setLabOrderForm({ ...labOrderForm, priority: e.target.value as 'routine' | 'urgent' | 'stat' })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="routine">Routine</option>
                  <option value="urgent">Urgent</option>
                  <option value="stat">STAT</option>
                </select>
                <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
                  {locale === 'ar' ? 'إرسال طلب التحليل' : 'Submit Lab Order'}
                </button>
              </form>
            )}

            {canWriteLabResult && (
              <form onSubmit={submitLabResult} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
                <h4 className="font-bold text-slate-900">
                  {locale === 'ar' ? 'إدخال نتيجة التحليل' : 'Record Lab Result'}
                </h4>
                <select
                  required
                  value={labResultForm.labOrderId}
                  onChange={(e) => setLabResultForm({ ...labResultForm, labOrderId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">{locale === 'ar' ? 'اختر طلب التحليل...' : 'Select Lab Order...'}</option>
                  {labOrders.map((lo) => (
                    <option key={lo.id} value={lo.id}>
                      {lo.order_number} · {lo.patient_name} — {lo.test_name}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  required
                  placeholder={locale === 'ar' ? 'ملخص النتيجة *' : 'Result Summary *'}
                  value={labResultForm.resultSummary}
                  onChange={(e) => setLabResultForm({ ...labResultForm, resultSummary: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder={locale === 'ar' ? 'المعدل المرجعي' : 'Reference Range'}
                  value={labResultForm.referenceRange}
                  onChange={(e) => setLabResultForm({ ...labResultForm, referenceRange: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={labResultForm.abnormalFlag}
                    onChange={(e) => setLabResultForm({ ...labResultForm, abnormalFlag: e.target.checked })}
                  />
                  <span>{locale === 'ar' ? 'نتيجة غير طبيعية / تحتاج مراجعة' : 'Flag as Abnormal'}</span>
                </label>
                <button type="submit" className="w-full rounded-xl bg-[#206EB6] text-white font-bold py-2.5 cursor-pointer">
                  {locale === 'ar' ? 'حفظ نتيجة التحليل' : 'Save Lab Result'}
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-7 space-y-3">
            {labOrders.map((lo) => (
              <div key={lo.id} className="bg-white rounded-2xl border border-slate-200 p-4 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[#441A8D]">{lo.order_number}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 font-bold uppercase">{lo.status}</span>
                </div>
                <p className="font-bold text-slate-900">
                  {lo.test_name} — {lo.patient_name}
                </p>
                {lo.result_summary && (
                  <p className={`p-2 rounded-lg ${lo.abnormal_flag ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
                    <strong>Result:</strong> {lo.result_summary} {lo.reference_range ? `(Ref: ${lo.reference_range})` : ''}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
