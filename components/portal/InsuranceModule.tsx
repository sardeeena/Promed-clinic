'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Building2, CheckCircle2, FileCheck2, Globe, ShieldAlert } from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';
import { CLAIM_STATUSES, type ClaimStatus } from '@/lib/domain/insurance';

interface ProviderRow {
  id: number;
  name: string;
  tpa_administrator: string | null;
  billing_mode: 'direct_billing' | 'reimbursement' | 'both';
  approval_status: 'pending_approval' | 'approved' | 'suspended' | 'expired';
  publicly_listed: number;
  contract_reference: string | null;
}

interface PolicyRow {
  id: number;
  patient_id: number;
  patient_number: string;
  patient_name: string;
  provider_name: string;
  provider_approval_status: string;
  policy_number: string;
  patient_share_pct: number;
  coverage_verified: number;
  latest_eligible: number | null;
  latest_verification_date: string | null;
}

interface ClaimRow {
  id: number;
  claim_number: string;
  patient_name: string;
  provider_name: string;
  invoice_number: string;
  status: ClaimStatus;
  claimed_amount_piastres: number;
  approved_amount_piastres: number;
  paid_amount_piastres: number;
  currency: string;
  resubmission_count: number;
  rejection_reason: string | null;
}

interface EnquiryRow {
  id: number;
  reference_code: string;
  full_name: string;
  nationality: string;
  phone: string;
  email: string;
  insurer_name: string | null;
  policy_number: string | null;
  preferred_language: string;
  urgency: string;
  status: string;
  coordinator_notes: string | null;
  created_at: string;
}

export function InsuranceModule() {
  const { locale } = useI18n();
  const { authFetch, user } = useAuth();

  const [tab, setTab] = useState<'claims' | 'policies' | 'providers' | 'intl'>('claims');
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [policies, setPolicies] = useState<PolicyRow[]>([]);
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [enquiries, setEnquiries] = useState<EnquiryRow[]>([]);
  const [patients, setPatients] = useState<Array<{ id: number; patient_number: string; full_name: string }>>([]);
  const [invoices, setInvoices] = useState<Array<{ id: number; invoice_number: string; patient_id: number; patient_name: string }>>([]);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [provForm, setProvForm] = useState({
    id: undefined as number | undefined,
    name: '',
    tpaAdministrator: '',
    billingMode: 'direct_billing' as 'direct_billing' | 'reimbursement' | 'both',
    approvalStatus: 'pending_approval' as 'pending_approval' | 'approved' | 'suspended' | 'expired',
    publiclyListed: false,
    contractReference: '',
  });

  const [polForm, setPolForm] = useState({
    patientId: '',
    providerId: '',
    policyNumber: '',
    policyholderName: '',
    patientSharePct: '20',
    deductibleEgp: '0',
  });

  const [eligForm, setEligForm] = useState({
    patientPolicyId: '',
    verificationMethod: 'portal' as 'portal' | 'phone' | 'email' | 'tpa_api' | 'written_confirmation',
    referenceNumber: '',
    isEligible: true,
    coverageNotes: '',
  });

  const [authForm, setAuthForm] = useState({
    patientPolicyId: '',
    requestedServices: '',
    estimatedAmountMajor: '',
    status: 'approved' as 'pending' | 'approved' | 'partially_approved' | 'rejected' | 'expired',
    authReference: '',
    gopReference: '',
    gopAmountMajor: '',
  });

  const [claimCreateForm, setClaimCreateForm] = useState({
    invoiceId: '',
    patientPolicyId: '',
  });

  const [claimUpdateForm, setClaimUpdateForm] = useState({
    claimId: '',
    status: 'submitted' as ClaimStatus,
    approvedAmountMajor: '',
    rejectionReason: '',
  });

  const perms = new Set(user?.permissions ?? []);
  const isAdmin = user?.role_code === 'super_admin';
  const canWriteIns = isAdmin || perms.has('insurance:write');
  const canIntl = isAdmin || perms.has('international:manage');

  const loadAll = useCallback(async () => {
    const [insRes, pRes, fRes] = await Promise.all([
      authFetch('/api/portal/insurance'),
      authFetch('/api/portal/patients'),
      authFetch('/api/portal/finance'),
    ]);
    if (insRes.ok) {
      const d = await insRes.json();
      setProviders(d.providers ?? []);
      setPolicies(d.policies ?? []);
      setClaims(d.claims ?? []);
      setEnquiries(d.enquiries ?? []);
    }
    if (pRes.ok) setPatients((await pRes.json()).patients ?? []);
    if (fRes.ok) setInvoices((await fRes.json()).invoices ?? []);
  }, [authFetch]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAll]);

  const submitProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/insurance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upsert_provider',
        ...provForm,
      }),
    });
    if (!res.ok) setErr((await res.json()).error || 'Could not save insurer');
    else {
      setMsg('Insurer contract record updated.');
      setProvForm({
        id: undefined,
        name: '',
        tpaAdministrator: '',
        billingMode: 'direct_billing',
        approvalStatus: 'pending_approval',
        publiclyListed: false,
        contractReference: '',
      });
      loadAll();
    }
  };

  const submitPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/insurance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_patient_policy',
        patientId: Number(polForm.patientId),
        providerId: Number(polForm.providerId),
        policyNumber: polForm.policyNumber,
        policyholderName: polForm.policyholderName,
        patientSharePct: Number(polForm.patientSharePct),
        deductiblePiastres: Math.round(Number(polForm.deductibleEgp || 0) * 100),
      }),
    });
    if (!res.ok) setErr((await res.json()).error || 'Failed to add policy');
    else {
      setMsg('Policy recorded as Unverified (requires explicit eligibility check).');
      loadAll();
    }
  };

  const submitEligibility = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/insurance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'record_eligibility',
        patientPolicyId: Number(eligForm.patientPolicyId),
        verificationMethod: eligForm.verificationMethod,
        referenceNumber: eligForm.referenceNumber,
        isEligible: eligForm.isEligible,
        coverageNotes: eligForm.coverageNotes || undefined,
      }),
    });
    if (!res.ok) setErr((await res.json()).error || 'Failed to log eligibility check');
    else {
      setMsg('Eligibility verification logged.');
      loadAll();
    }
  };

  const submitAuthGop = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/insurance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_authorisation',
        patientPolicyId: Number(authForm.patientPolicyId),
        requestedServices: authForm.requestedServices,
        estimatedAmountPiastres: Math.round(Number(authForm.estimatedAmountMajor || 0) * 100),
        status: authForm.status,
        authReference: authForm.authReference || undefined,
        gopReference: authForm.gopReference || undefined,
        gopAmountPiastres: authForm.gopAmountMajor ? Math.round(Number(authForm.gopAmountMajor) * 100) : undefined,
      }),
    });
    if (!res.ok) setErr((await res.json()).error || 'Failed to save authorisation');
    else {
      setMsg('Pre-authorisation & GOP saved.');
      loadAll();
    }
  };

  const submitCreateClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/insurance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_claim',
        invoiceId: Number(claimCreateForm.invoiceId),
        patientPolicyId: Number(claimCreateForm.patientPolicyId),
      }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Could not create claim');
    else {
      setMsg(`Claim ${d.claimNumber} created (${d.status}).`);
      loadAll();
    }
  };

  const submitClaimTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/insurance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_claim_status',
        claimId: Number(claimUpdateForm.claimId),
        status: claimUpdateForm.status,
        approvedAmountPiastres: claimUpdateForm.approvedAmountMajor
          ? Math.round(Number(claimUpdateForm.approvedAmountMajor) * 100)
          : undefined,
        rejectionReason: claimUpdateForm.rejectionReason || undefined,
      }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Transition rejected');
    else {
      setMsg('Claim status updated.');
      loadAll();
    }
  };

  const updateEnquiryStatus = async (enquiryId: number, status: string, coordinatorNotes?: string) => {
    const res = await authFetch('/api/portal/insurance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_enquiry', enquiryId, status, coordinatorNotes }),
    });
    if (res.ok) {
      setMsg('International enquiry updated.');
      loadAll();
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('claims')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'claims' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'المطالبات الطبية' : 'Claims Pipeline'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('policies')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'policies' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'الوثائق والأهلية والموافقات' : 'Policies, Eligibility & GOP'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('providers')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'providers' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'شركات التأمين' : 'Insurers & Approvals'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('intl')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'intl' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'المرضى الدوليون' : 'Int’l Patient Desk'} ({enquiries.length})</span>
          </button>
        </div>
      </div>

      {err && <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs font-semibold">{err}</div>}
      {msg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 rounded-xl text-xs font-semibold flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          <span>{msg}</span>
        </div>
      )}

      {tab === 'claims' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canWriteIns && (
            <div className="lg:col-span-5 space-y-4">
              <form onSubmit={submitCreateClaim} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
                <h3 className="font-bold text-[#441A8D] text-sm">Create Insurance Claim</h3>
                <select
                  required
                  value={claimCreateForm.invoiceId}
                  onChange={(e) => setClaimCreateForm({ ...claimCreateForm, invoiceId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">Select Invoice...</option>
                  {invoices.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.invoice_number} · {i.patient_name}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={claimCreateForm.patientPolicyId}
                  onChange={(e) => setClaimCreateForm({ ...claimCreateForm, patientPolicyId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">Select Patient Policy...</option>
                  {policies.map((pol) => (
                    <option key={pol.id} value={pol.id}>
                      {pol.patient_name} · {pol.provider_name} ({pol.coverage_verified ? 'Verified' : 'Unverified'})
                    </option>
                  ))}
                </select>
                <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
                  Create Claim
                </button>
              </form>

              <form onSubmit={submitClaimTransition} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
                <h4 className="font-bold text-slate-900">Advance Claim State / Resubmit</h4>
                <select
                  required
                  value={claimUpdateForm.claimId}
                  onChange={(e) => setClaimUpdateForm({ ...claimUpdateForm, claimId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">Select Claim...</option>
                  {claims.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.claim_number} ({c.status})
                    </option>
                  ))}
                </select>
                <select
                  value={claimUpdateForm.status}
                  onChange={(e) => setClaimUpdateForm({ ...claimUpdateForm, status: e.target.value as ClaimStatus })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  {CLAIM_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Approved Amount (if approved)"
                  value={claimUpdateForm.approvedAmountMajor}
                  onChange={(e) => setClaimUpdateForm({ ...claimUpdateForm, approvedAmountMajor: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="Rejection / Insurer Reason"
                  value={claimUpdateForm.rejectionReason}
                  onChange={(e) => setClaimUpdateForm({ ...claimUpdateForm, rejectionReason: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <button type="submit" className="w-full rounded-xl bg-[#206EB6] text-white font-bold py-2.5 cursor-pointer">
                  Update Claim Status
                </button>
              </form>
            </div>
          )}

          <div className={`${canWriteIns ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}>
            {claims.map((c) => (
              <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-4 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[#441A8D]">{c.claim_number}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 font-bold uppercase">{c.status}</span>
                </div>
                <p className="font-bold text-slate-900">
                  {c.patient_name} · {c.provider_name} · {c.invoice_number}
                </p>
                <p className="text-slate-600 tabular-nums">
                  Claimed: {(c.claimed_amount_piastres / 100).toFixed(2)} {c.currency} · Approved:{' '}
                  {(c.approved_amount_piastres / 100).toFixed(2)} {c.currency} · Resubmissions: {c.resubmission_count}
                </p>
                {c.rejection_reason && <p className="text-red-700">Rejection: {c.rejection_reason}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'policies' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canWriteIns && (
            <div className="lg:col-span-5 space-y-4">
              <form onSubmit={submitPolicy} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5 text-xs">
                <h3 className="font-bold text-[#441A8D] text-sm">Add Patient Policy (Starts Unverified)</h3>
                <select
                  required
                  value={polForm.patientId}
                  onChange={(e) => setPolForm({ ...polForm, patientId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">Select Patient...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.patient_number})
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={polForm.providerId}
                  onChange={(e) => setPolForm({ ...polForm, providerId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">Select Insurer...</option>
                  {providers.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.name} ({pr.approval_status})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="Policy Number *"
                  value={polForm.policyNumber}
                  onChange={(e) => setPolForm({ ...polForm, policyNumber: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="text"
                  required
                  placeholder="Policyholder Name *"
                  value={polForm.policyholderName}
                  onChange={(e) => setPolForm({ ...polForm, policyholderName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    placeholder="Co-pay %"
                    value={polForm.patientSharePct}
                    onChange={(e) => setPolForm({ ...polForm, patientSharePct: e.target.value })}
                    className="rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Deductible EGP"
                    value={polForm.deductibleEgp}
                    onChange={(e) => setPolForm({ ...polForm, deductibleEgp: e.target.value })}
                    className="rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                </div>
                <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2 cursor-pointer">
                  Save Unverified Policy
                </button>
              </form>

              <form onSubmit={submitEligibility} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5 text-xs">
                <h4 className="font-bold text-slate-900">Record Explicit Eligibility Verification</h4>
                <select
                  required
                  value={eligForm.patientPolicyId}
                  onChange={(e) => setEligForm({ ...eligForm, patientPolicyId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">Select Policy...</option>
                  {policies.map((pol) => (
                    <option key={pol.id} value={pol.id}>
                      {pol.patient_name} · {pol.policy_number}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={eligForm.verificationMethod}
                    onChange={(e) =>
                      setEligForm({
                        ...eligForm,
                        verificationMethod: e.target.value as 'portal' | 'phone' | 'email' | 'tpa_api' | 'written_confirmation',
                      })
                    }
                    className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
                  >
                    <option value="portal">Insurer Portal</option>
                    <option value="phone">Phone Desk</option>
                    <option value="email">Written Email</option>
                    <option value="written_confirmation">Written Confirmation</option>
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Verification Ref # *"
                    value={eligForm.referenceNumber}
                    onChange={(e) => setEligForm({ ...eligForm, referenceNumber: e.target.value })}
                    className="rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                </div>
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={eligForm.isEligible}
                    onChange={(e) => setEligForm({ ...eligForm, isEligible: e.target.checked })}
                  />
                  <span>Confirmed Eligible by Insurer</span>
                </label>
                <button type="submit" className="w-full rounded-xl bg-[#16A34A] text-white font-bold py-2 cursor-pointer">
                  Log Eligibility Verification
                </button>
              </form>

              <form onSubmit={submitAuthGop} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5 text-xs">
                <h4 className="font-bold text-slate-900">Pre-Authorisation & GOP</h4>
                <select
                  required
                  value={authForm.patientPolicyId}
                  onChange={(e) => setAuthForm({ ...authForm, patientPolicyId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">Select Policy...</option>
                  {policies.map((pol) => (
                    <option key={pol.id} value={pol.id}>
                      {pol.patient_name} · {pol.policy_number}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="Requested Services *"
                  value={authForm.requestedServices}
                  onChange={(e) => setAuthForm({ ...authForm, requestedServices: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    required
                    placeholder="Estimated Amount *"
                    value={authForm.estimatedAmountMajor}
                    onChange={(e) => setAuthForm({ ...authForm, estimatedAmountMajor: e.target.value })}
                    className="rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                  <input
                    type="text"
                    placeholder="GOP Reference #"
                    value={authForm.gopReference}
                    onChange={(e) => setAuthForm({ ...authForm, gopReference: e.target.value })}
                    className="rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                </div>
                <button type="submit" className="w-full rounded-xl bg-[#206EB6] text-white font-bold py-2 cursor-pointer">
                  Save Authorisation / GOP
                </button>
              </form>
            </div>
          )}

          <div className={`${canWriteIns ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}>
            {policies.map((pol) => (
              <div key={pol.id} className="bg-white rounded-2xl border border-slate-200 p-4 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">
                    {pol.patient_name} ({pol.patient_number})
                  </p>
                  <p className="text-slate-600">
                    {pol.provider_name} ({pol.provider_approval_status}) · Policy #{pol.policy_number} · Co-pay {pol.patient_share_pct}%
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg font-bold ${
                    pol.coverage_verified ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {pol.coverage_verified ? 'Verified Eligible' : 'Unverified Card/Policy'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'providers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canWriteIns && (
            <form onSubmit={submitProvider} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
              <h3 className="font-bold text-[#441A8D] text-sm">
                Add / Verify Insurer Partner (Never publicly listed until approved)
              </h3>
              <input
                type="text"
                required
                placeholder="Insurance / TPA Name *"
                value={provForm.name}
                onChange={(e) => setProvForm({ ...provForm, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                type="text"
                placeholder="Contract Reference #"
                value={provForm.contractReference}
                onChange={(e) => setProvForm({ ...provForm, contractReference: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={provForm.billingMode}
                  onChange={(e) =>
                    setProvForm({
                      ...provForm,
                      billingMode: e.target.value as 'direct_billing' | 'reimbursement' | 'both',
                    })
                  }
                  className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
                >
                  <option value="direct_billing">Direct Billing</option>
                  <option value="reimbursement">Reimbursement Only</option>
                  <option value="both">Both</option>
                </select>
                <select
                  value={provForm.approvalStatus}
                  onChange={(e) =>
                    setProvForm({
                      ...provForm,
                      approvalStatus: e.target.value as 'pending_approval' | 'approved' | 'suspended' | 'expired',
                    })
                  }
                  className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
                >
                  <option value="pending_approval">Pending Approval</option>
                  <option value="approved">Approved Contract</option>
                  <option value="suspended">Suspended</option>
                  <option value="expired">Expired</option>
                </select>
              </div>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={provForm.publiclyListed}
                  onChange={(e) => setProvForm({ ...provForm, publiclyListed: e.target.checked })}
                />
                <span>List publicly on Insurance page (only shown when Approved)</span>
              </label>
              <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
                Save Insurer Contract
              </button>
            </form>
          )}

          <div className={`${canWriteIns ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-2.5`}>
            {providers.map((pr) => (
              <div key={pr.id} className="bg-white rounded-2xl border border-slate-200 p-4 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">{pr.name}</p>
                  <p className="text-slate-600">
                    Mode: {pr.billing_mode} · Status: {pr.approval_status} · Public:{' '}
                    {pr.publicly_listed ? 'Yes' : 'No'}
                  </p>
                </div>
                {canWriteIns && (
                  <button
                    type="button"
                    onClick={() =>
                      setProvForm({
                        id: pr.id,
                        name: pr.name,
                        tpaAdministrator: pr.tpa_administrator || '',
                        billingMode: pr.billing_mode,
                        approvalStatus: pr.approval_status,
                        publiclyListed: pr.publicly_listed === 1,
                        contractReference: pr.contract_reference || '',
                      })
                    }
                    className="px-3 py-1 rounded-lg border border-[#DCD1EE] text-[#441A8D] font-bold cursor-pointer"
                  >
                    Edit
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'intl' && (
        <div className="space-y-3">
          {enquiries.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              No international patient desk enquiries submitted yet.
            </div>
          ) : (
            enquiries.map((enq) => (
              <div key={enq.id} className="bg-white rounded-2xl border border-slate-200 p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#441A8D]">{enq.reference_code}</span>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-bold uppercase">{enq.urgency}</span>
                    {canIntl && (
                      <select
                        value={enq.status}
                        onChange={(e) => updateEnquiryStatus(enq.id, e.target.value)}
                        className="rounded-lg border border-slate-200 px-2 py-1 bg-white font-bold"
                      >
                        <option value="new">new</option>
                        <option value="contacted">contacted</option>
                        <option value="collecting_docs">collecting_docs</option>
                        <option value="eligibility_pending">eligibility_pending</option>
                        <option value="appointment_scheduled">appointment_scheduled</option>
                        <option value="closed">closed</option>
                      </select>
                    )}
                  </div>
                </div>
                <p className="font-bold text-slate-900">
                  {enq.full_name} ({enq.nationality}) · {enq.phone} · {enq.email}
                </p>
                {enq.insurer_name && (
                  <p className="text-slate-600">
                    Insurer: {enq.insurer_name} {enq.policy_number ? `(Policy ${enq.policy_number})` : ''}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
