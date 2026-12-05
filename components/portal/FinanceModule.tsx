'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Printer, Receipt, TrendingUp, Wallet } from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';
import { formatCurrency } from '@/lib/domain/finance';

interface InvoiceRow {
  id: number;
  invoice_number: string;
  patient_id: number;
  patient_number: string;
  patient_name: string;
  currency: 'EGP' | 'USD' | 'EUR' | 'GBP';
  subtotal_piastres: number;
  discount_piastres: number;
  tax_piastres: number;
  total_piastres: number;
  insurer_portion_piastres: number;
  patient_portion_piastres: number;
  paid_piastres: number;
  refunded_piastres: number;
  status: string;
  issued_at: string;
  items: Array<{ id: number; item_type: string; description: string; quantity: number; unit_price_piastres: number; line_total_piastres: number }>;
  payments: Array<{ id: number; receipt_number: string; payer_type: string; payment_method: string; amount_piastres: number; paid_at: string }>;
  refunds: Array<{ id: number; refund_number: string; amount_piastres: number; reason: string; refunded_at: string }>;
}

interface ExpenseRow {
  id: number;
  vendor_name: string;
  description: string;
  amount_piastres: number;
  currency: string;
  payment_method: string;
  expense_date: string;
  category_en: string;
  category_ar: string;
}

interface ClosingRow {
  id: number;
  closing_date: string;
  cash_collected_piastres: number;
  card_collected_piastres: number;
  cash_refunded_piastres: number;
  cash_expenses_piastres: number;
  expected_cash_drawer_piastres: number;
  actual_counted_cash_piastres: number;
  variance_piastres: number;
}

interface DoctorRevRow {
  id: number;
  display_name_en: string;
  display_name_ar: string;
  appointment_count: number;
  billed_piastres: number;
  collected_piastres: number;
}

function getCairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function FinanceModule() {
  const { locale } = useI18n();
  const { authFetch, user } = useAuth();

  const [tab, setTab] = useState<'invoices' | 'expenses' | 'closing' | 'reports'>('invoices');
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [categories, setCategories] = useState<Array<{ id: number; kind: string; name_en: string; name_ar: string }>>([]);
  const [closings, setClosings] = useState<ClosingRow[]>([]);
  const [doctorRevenue, setDoctorRevenue] = useState<DoctorRevRow[]>([]);
  const [todaySummary, setTodaySummary] = useState({
    date: getCairoToday(),
    cashCollectedPiastres: 0,
    cardCollectedPiastres: 0,
    cashRefundedPiastres: 0,
    cashExpensesPiastres: 0,
  });

  const [patients, setPatients] = useState<Array<{ id: number; patient_number: string; full_name: string }>>([]);
  const [services, setServices] = useState<Array<{ id: number; name_en: string; name_ar: string; default_price_piastres: number }>>([]);
  const [policies, setPolicies] = useState<Array<{ id: number; patient_id: number; policy_number: string; provider_name: string }>>([]);

  const [printInvoice, setPrintInvoice] = useState<InvoiceRow | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [invForm, setInvForm] = useState({
    patientId: '',
    patientPolicyId: '',
    currency: 'EGP' as 'EGP' | 'USD' | 'EUR' | 'GBP',
    discountEgp: '0',
    discountReason: '',
    itemType: 'consultation' as 'consultation' | 'service' | 'laboratory' | 'medication' | 'other',
    serviceId: '',
    description: '',
    quantity: '1',
    unitPriceMajor: '',
  });

  const [payForm, setPayForm] = useState({
    invoiceId: '',
    payerType: 'patient' as 'patient' | 'insurer' | 'tpa',
    paymentMethod: 'cash' as 'cash' | 'card' | 'bank_transfer' | 'insurer_settlement',
    amountMajor: '',
    referenceNote: '',
  });

  const [refundForm, setRefundForm] = useState({
    invoiceId: '',
    amountMajor: '',
    refundMethod: 'cash' as 'cash' | 'card_reversal' | 'bank_transfer',
    reason: '',
  });

  const [expForm, setExpForm] = useState({
    categoryId: '',
    vendorName: '',
    description: '',
    amountMajor: '',
    currency: 'EGP' as 'EGP' | 'USD' | 'EUR' | 'GBP',
    paymentMethod: 'cash' as 'cash' | 'bank_transfer' | 'card',
    expenseDate: getCairoToday(),
  });

  const [closeForm, setCloseForm] = useState({
    closingDate: getCairoToday(),
    actualCountedMajor: '',
    notes: '',
  });

  const perms = new Set(user?.permissions ?? []);
  const isAdmin = user?.role_code === 'super_admin';
  const canWriteBilling = isAdmin || perms.has('billing:write');
  const canRefund = isAdmin || perms.has('billing:refund');
  const canReconcile = isAdmin || perms.has('billing:reconcile');
  const canExpense = isAdmin || perms.has('expenses:write');

  const loadAll = useCallback(async () => {
    const [fRes, pRes, cRes, iRes] = await Promise.all([
      authFetch('/api/portal/finance'),
      authFetch('/api/portal/patients'),
      fetch('/api/public/clinic'),
      authFetch('/api/portal/insurance'),
    ]);
    if (fRes.ok) {
      const f = await fRes.json();
      setInvoices(f.invoices ?? []);
      setExpenses(f.expenses ?? []);
      setCategories(f.categories ?? []);
      setClosings(f.closings ?? []);
      setDoctorRevenue(f.doctorRevenue ?? []);
      if (f.todaySummary) setTodaySummary(f.todaySummary);
    }
    if (pRes.ok) setPatients((await pRes.json()).patients ?? []);
    if (cRes.ok) setServices((await cRes.json()).services ?? []);
    if (iRes.ok) setPolicies((await iRes.json()).policies ?? []);
  }, [authFetch]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAll]);

  const handleSelectService = (sid: string) => {
    const svc = services.find((s) => s.id === Number(sid));
    if (svc) {
      setInvForm((prev) => ({
        ...prev,
        serviceId: sid,
        description: locale === 'ar' ? svc.name_ar : svc.name_en,
        unitPriceMajor: String((svc.default_price_piastres / 100).toFixed(2)),
      }));
    } else {
      setInvForm((prev) => ({ ...prev, serviceId: '' }));
    }
  };

  const submitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const res = await authFetch('/api/portal/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_invoice',
        patientId: Number(invForm.patientId),
        patientPolicyId: invForm.patientPolicyId ? Number(invForm.patientPolicyId) : undefined,
        currency: invForm.currency,
        discountPiastres: Math.round(Number(invForm.discountEgp || 0) * 100),
        discountReason: invForm.discountReason || undefined,
        items: [
          {
            serviceId: invForm.serviceId ? Number(invForm.serviceId) : undefined,
            itemType: invForm.itemType,
            description: invForm.description,
            quantity: Number(invForm.quantity || 1),
            unitPricePiastres: Math.round(Number(invForm.unitPriceMajor || 0) * 100),
          },
        ],
      }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Could not create invoice');
    else {
      setMsg(`Issued ${d.invoiceNumber}`);
      setInvForm((prev) => ({ ...prev, serviceId: '', description: '', unitPriceMajor: '', discountEgp: '0', discountReason: '' }));
      loadAll();
    }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'record_payment',
        invoiceId: Number(payForm.invoiceId),
        payerType: payForm.payerType,
        paymentMethod: payForm.paymentMethod,
        amountPiastres: Math.round(Number(payForm.amountMajor || 0) * 100),
        referenceNote: payForm.referenceNote || undefined,
      }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Payment failed');
    else {
      setMsg(`Receipt ${d.receiptNumber} (${d.invoiceStatus})`);
      setPayForm((prev) => ({ ...prev, amountMajor: '', referenceNote: '' }));
      loadAll();
    }
  };

  const submitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'record_refund',
        invoiceId: Number(refundForm.invoiceId),
        amountPiastres: Math.round(Number(refundForm.amountMajor || 0) * 100),
        refundMethod: refundForm.refundMethod,
        reason: refundForm.reason,
      }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Refund failed');
    else {
      setMsg(`Refund ${d.refundNumber} issued.`);
      setRefundForm((prev) => ({ ...prev, amountMajor: '', reason: '' }));
      loadAll();
    }
  };

  const submitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'record_expense',
        categoryId: Number(expForm.categoryId),
        vendorName: expForm.vendorName,
        description: expForm.description,
        amountPiastres: Math.round(Number(expForm.amountMajor || 0) * 100),
        currency: expForm.currency,
        paymentMethod: expForm.paymentMethod,
        expenseDate: expForm.expenseDate,
      }),
    });
    if (!res.ok) setErr((await res.json()).error || 'Expense failed');
    else {
      setMsg('Expense recorded.');
      setExpForm((prev) => ({ ...prev, vendorName: '', description: '', amountMajor: '' }));
      loadAll();
    }
  };

  const submitCashClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'close_daily_cash',
        closingDate: closeForm.closingDate,
        actualCountedCashPiastres: Math.round(Number(closeForm.actualCountedMajor || 0) * 100),
        notes: closeForm.notes || undefined,
      }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Cash closing failed');
    else {
      setMsg(`Cash closing saved for ${closeForm.closingDate}`);
      loadAll();
    }
  };

  const patientPolicies = policies.filter((pol) => String(pol.patient_id) === invForm.patientId);
  const expectedDrawerToday =
    todaySummary.cashCollectedPiastres - todaySummary.cashRefundedPiastres - todaySummary.cashExpensesPiastres;

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('invoices')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'invoices' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'الفواتير والمدفوعات' : 'Invoices & Payments'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('expenses')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'expenses' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'المصروفات' : 'Expenses'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('closing')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'closing' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'إغلاق الخزينة اليومي' : 'Daily Cash Closing'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('reports')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'reports' ? 'bg-white text-[#441A8D] shadow-xs' : 'text-slate-600'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'إيرادات الأطباء' : 'Clinician Revenue'}</span>
          </button>
        </div>

        <div className="text-xs font-mono text-slate-600 tabular-nums">
          Today Cash Drawer Expected: <strong>{formatCurrency(expectedDrawerToday, 'EGP', locale)}</strong>
        </div>
      </div>

      {err && <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs font-semibold">{err}</div>}
      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 rounded-xl text-xs font-semibold">{msg}</div>}

      {tab === 'invoices' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Forms */}
          <div className="lg:col-span-5 space-y-4 no-print">
            {canWriteBilling && (
              <form onSubmit={submitInvoice} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
                <h3 className="font-bold text-[#441A8D] text-sm">
                  {locale === 'ar' ? 'إصدار فاتورة مريض' : 'Create Itemized Invoice'}
                </h3>
                <select
                  required
                  value={invForm.patientId}
                  onChange={(e) => setInvForm({ ...invForm, patientId: e.target.value, patientPolicyId: '' })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">{locale === 'ar' ? 'اختر المريض *' : 'Select Patient *'}</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.patient_number})
                    </option>
                  ))}
                </select>

                {patientPolicies.length > 0 && (
                  <select
                    value={invForm.patientPolicyId}
                    onChange={(e) => setInvForm({ ...invForm, patientPolicyId: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                  >
                    <option value="">{locale === 'ar' ? 'دفع ذاتي (بدون تأمين)' : 'Self-Pay (No policy split)'}</option>
                    {patientPolicies.map((pol) => (
                      <option key={pol.id} value={pol.id}>
                        {pol.provider_name} · {pol.policy_number}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={invForm.serviceId}
                  onChange={(e) => handleSelectService(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">{locale === 'ar' ? 'اختر خدمة من التعريفة (اختياري)' : 'Optional: Quick-fill from clinic tariff...'}</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {locale === 'ar' ? s.name_ar : s.name_en} ({(s.default_price_piastres / 100).toFixed(0)} EGP)
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  required
                  placeholder={locale === 'ar' ? 'وصف البند / الكشف *' : 'Service / Item Description *'}
                  value={invForm.description}
                  onChange={(e) => setInvForm({ ...invForm, description: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />

                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={invForm.currency}
                    onChange={(e) =>
                      setInvForm({ ...invForm, currency: e.target.value as 'EGP' | 'USD' | 'EUR' | 'GBP' })
                    }
                    className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
                  >
                    <option value="EGP">EGP</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    required
                    placeholder="Qty"
                    value={invForm.quantity}
                    onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })}
                    className="rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    required
                    placeholder="Unit Price *"
                    value={invForm.unitPriceMajor}
                    onChange={(e) => setInvForm({ ...invForm, unitPriceMajor: e.target.value })}
                    className="rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                </div>

                {canRefund && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      placeholder="Discount (authorized)"
                      value={invForm.discountEgp}
                      onChange={(e) => setInvForm({ ...invForm, discountEgp: e.target.value })}
                      className="rounded-xl border border-slate-200 px-2.5 py-2"
                    />
                    <input
                      type="text"
                      placeholder="Discount reason"
                      value={invForm.discountReason}
                      onChange={(e) => setInvForm({ ...invForm, discountReason: e.target.value })}
                      className="rounded-xl border border-slate-200 px-2.5 py-2"
                    />
                  </div>
                )}

                <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
                  {locale === 'ar' ? 'إصدار الفاتورة' : 'Issue Invoice'}
                </button>
              </form>
            )}

            {canWriteBilling && (
              <form onSubmit={submitPayment} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5 text-xs">
                <h4 className="font-bold text-slate-900">
                  {locale === 'ar' ? 'تحصيل دفعة / سداد جزئي أو كلي' : 'Record Payment / Receipt'}
                </h4>
                <select
                  required
                  value={payForm.invoiceId}
                  onChange={(e) => setPayForm({ ...payForm, invoiceId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">{locale === 'ar' ? 'اختر الفاتورة...' : 'Select Invoice...'}</option>
                  {invoices
                    .filter((i) => i.status !== 'void')
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.invoice_number} · {i.patient_name} ({(i.total_piastres / 100).toFixed(2)} {i.currency})
                      </option>
                    ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={payForm.paymentMethod}
                    onChange={(e) =>
                      setPayForm({
                        ...payForm,
                        paymentMethod: e.target.value as 'cash' | 'card' | 'bank_transfer' | 'insurer_settlement',
                      })
                    }
                    className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
                  >
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="insurer_settlement">Insurer Settlement</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="Amount *"
                    value={payForm.amountMajor}
                    onChange={(e) => setPayForm({ ...payForm, amountMajor: e.target.value })}
                    className="rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                </div>
                <button type="submit" className="w-full rounded-xl bg-[#16A34A] text-white font-bold py-2 cursor-pointer">
                  {locale === 'ar' ? 'تسجيل السداد وإصدار إيصال' : 'Record Payment'}
                </button>
              </form>
            )}

            {canRefund && (
              <form onSubmit={submitRefund} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5 text-xs">
                <h4 className="font-bold text-slate-900">
                  {locale === 'ar' ? 'إصدار مرتجع مالي (بصلاحية معتمدة)' : 'Authorized Refund'}
                </h4>
                <select
                  required
                  value={refundForm.invoiceId}
                  onChange={(e) => setRefundForm({ ...refundForm, invoiceId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <option value="">Select Paid Invoice...</option>
                  {invoices
                    .filter((i) => i.paid_piastres > i.refunded_piastres)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.invoice_number} · Paid {((i.paid_piastres - i.refunded_piastres) / 100).toFixed(2)} {i.currency}
                      </option>
                    ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="Refund Amount *"
                    value={refundForm.amountMajor}
                    onChange={(e) => setRefundForm({ ...refundForm, amountMajor: e.target.value })}
                    className="rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                  <select
                    value={refundForm.refundMethod}
                    onChange={(e) =>
                      setRefundForm({
                        ...refundForm,
                        refundMethod: e.target.value as 'cash' | 'card_reversal' | 'bank_transfer',
                      })
                    }
                    className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
                  >
                    <option value="cash">Cash</option>
                    <option value="card_reversal">Card Reversal</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Refund reason *"
                  value={refundForm.reason}
                  onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                />
                <button type="submit" className="w-full rounded-xl border border-red-300 text-red-700 font-bold py-2 cursor-pointer">
                  {locale === 'ar' ? 'اعتماد المرتجع' : 'Issue Refund'}
                </button>
              </form>
            )}
          </div>

          {/* Invoice List + Printable View */}
          <div className="lg:col-span-7 space-y-4">
            {printInvoice && (
              <div className="bg-white rounded-2xl border-2 border-[#441A8D] p-6 space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <p className="font-extrabold text-[#441A8D] text-base">Promed Clinics — Invoice / Tax Receipt</p>
                    <p className="font-mono text-slate-600">{printInvoice.invoice_number}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#441A8D] text-white font-bold no-print cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{locale === 'ar' ? 'طباعة' : 'Print'}</span>
                  </button>
                </div>
                <p>
                  <strong>Patient:</strong> {printInvoice.patient_name} ({printInvoice.patient_number})
                </p>
                <table className="w-full">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-1 text-start">Item</th>
                      <th className="py-1 text-end">Qty</th>
                      <th className="py-1 text-end">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {printInvoice.items.map((it) => (
                      <tr key={it.id} className="border-b border-slate-100">
                        <td className="py-1.5">{it.description}</td>
                        <td className="py-1.5 text-end tabular-nums">{it.quantity}</td>
                        <td className="py-1.5 text-end tabular-nums">
                          {formatCurrency(it.line_total_piastres, printInvoice.currency, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex justify-between font-bold text-sm pt-2">
                  <span>Total ({printInvoice.status.toUpperCase()})</span>
                  <span className="tabular-nums">
                    {formatCurrency(printInvoice.total_piastres, printInvoice.currency, locale)}
                  </span>
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 no-print">
              <h3 className="font-bold text-slate-900 text-sm">
                {locale === 'ar' ? 'سجل الفواتير' : 'Invoices'} ({invoices.length})
              </h3>
              <div className="space-y-2.5">
                {invoices.map((inv) => {
                  const netPaid = inv.paid_piastres - inv.refunded_piastres;
                  return (
                    <div key={inv.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#441A8D]">{inv.invoice_number}</span>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-slate-100 font-bold uppercase text-[11px]">{inv.status}</span>
                          <button
                            type="button"
                            onClick={() => setPrintInvoice(inv)}
                            className="inline-flex items-center gap-1 text-[#206EB6] font-bold cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print</span>
                          </button>
                        </div>
                      </div>
                      <p className="font-bold text-slate-900">
                        {inv.patient_name} ({inv.patient_number})
                      </p>
                      <div className="flex flex-wrap gap-4 text-slate-600 tabular-nums">
                        <span>Total: {formatCurrency(inv.total_piastres, inv.currency, locale)}</span>
                        <span>Paid Net: {formatCurrency(netPaid, inv.currency, locale)}</span>
                        <span>Patient Share: {formatCurrency(inv.patient_portion_piastres, inv.currency, locale)}</span>
                        {inv.insurer_portion_piastres > 0 && (
                          <span className="text-[#206EB6] font-semibold">
                            Insurer Share: {formatCurrency(inv.insurer_portion_piastres, inv.currency, locale)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canExpense && (
            <form onSubmit={submitExpense} className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
              <h3 className="font-bold text-[#441A8D] text-sm">
                {locale === 'ar' ? 'تسجيل مصروف تشغيلي' : 'Record Clinic Expense'}
              </h3>
              <select
                required
                value={expForm.categoryId}
                onChange={(e) => setExpForm({ ...expForm, categoryId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
              >
                <option value="">Select Category...</option>
                {categories
                  .filter((c) => c.kind === 'expense')
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {locale === 'ar' ? c.name_ar : c.name_en}
                    </option>
                  ))}
              </select>
              <input
                type="text"
                required
                placeholder="Vendor Name *"
                value={expForm.vendorName}
                onChange={(e) => setExpForm({ ...expForm, vendorName: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                type="text"
                required
                placeholder="Description *"
                value={expForm.description}
                onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="Amount *"
                  value={expForm.amountMajor}
                  onChange={(e) => setExpForm({ ...expForm, amountMajor: e.target.value })}
                  className="rounded-xl border border-slate-200 px-2.5 py-2"
                />
                <select
                  value={expForm.paymentMethod}
                  onChange={(e) =>
                    setExpForm({ ...expForm, paymentMethod: e.target.value as 'cash' | 'bank_transfer' | 'card' })
                  }
                  className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
                >
                  <option value="cash">Cash Drawer</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                </select>
              </div>
              <input
                type="date"
                required
                value={expForm.expenseDate}
                onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
                {locale === 'ar' ? 'تسجيل المصروف' : 'Save Expense'}
              </button>
            </form>
          )}

          <div className={`${canExpense ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs`}>
            <h3 className="font-bold text-slate-900 text-sm">
              {locale === 'ar' ? 'سجل المصروفات' : 'Expense Ledger'}
            </h3>
            {expenses.map((ex) => (
              <div key={ex.id} className="flex flex-wrap items-center justify-between border-b border-slate-100 py-2">
                <div>
                  <p className="font-bold text-slate-900">
                    {ex.vendor_name} — {ex.description}
                  </p>
                  <p className="text-slate-500">
                    {ex.expense_date} · {locale === 'ar' ? ex.category_ar : ex.category_en} · {ex.payment_method}
                  </p>
                </div>
                <span className="font-mono font-bold text-red-700 tabular-nums">
                  -{formatCurrency(ex.amount_piastres, ex.currency, locale)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'closing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canReconcile && (
            <form onSubmit={submitCashClosing} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
              <h3 className="font-bold text-[#441A8D] text-sm">
                {locale === 'ar' ? 'تقفيل ومطابقة الخزينة اليومية' : 'Daily Cash Drawer Reconciliation'}
              </h3>
              <div className="rounded-xl bg-[#F4F1FA] p-3 space-y-1 tabular-nums">
                <p>Cash Collected Today: {formatCurrency(todaySummary.cashCollectedPiastres, 'EGP', locale)}</p>
                <p>Card Collected Today: {formatCurrency(todaySummary.cardCollectedPiastres, 'EGP', locale)}</p>
                <p>Cash Refunded Today: {formatCurrency(todaySummary.cashRefundedPiastres, 'EGP', locale)}</p>
                <p>Cash Expenses Today: {formatCurrency(todaySummary.cashExpensesPiastres, 'EGP', locale)}</p>
                <p className="font-bold text-[#441A8D]">
                  Expected Cash Drawer: {formatCurrency(expectedDrawerToday, 'EGP', locale)}
                </p>
              </div>
              <input
                type="date"
                required
                value={closeForm.closingDate}
                onChange={(e) => setCloseForm({ ...closeForm, closingDate: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                type="number"
                step="0.01"
                min={0}
                required
                placeholder="Actual Counted Cash (EGP) *"
                value={closeForm.actualCountedMajor}
                onChange={(e) => setCloseForm({ ...closeForm, actualCountedMajor: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                type="text"
                placeholder="Closing Notes"
                value={closeForm.notes}
                onChange={(e) => setCloseForm({ ...closeForm, notes: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
                {locale === 'ar' ? 'اعتماد إغلاق اليوم' : 'Submit Daily Closing'}
              </button>
            </form>
          )}

          <div className={`${canReconcile ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs`}>
            <h3 className="font-bold text-slate-900 text-sm">
              {locale === 'ar' ? 'سجل الإغلاقات السابقة' : 'Closed Cash Days'}
            </h3>
            {closings.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <div>
                  <p className="font-bold text-[#441A8D]">{c.closing_date}</p>
                  <p className="text-slate-600">
                    Expected: {formatCurrency(c.expected_cash_drawer_piastres, 'EGP', locale)} · Counted:{' '}
                    {formatCurrency(c.actual_counted_cash_piastres, 'EGP', locale)}
                  </p>
                </div>
                <span className={`font-mono font-bold ${c.variance_piastres === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                  Variance: {formatCurrency(c.variance_piastres, 'EGP', locale)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
          <h3 className="font-bold text-[#441A8D] text-sm">
            {locale === 'ar' ? 'تقرير الإيرادات حسب الطبيب / العيادة (EGP)' : 'Revenue Summary by Clinician / Duty Slot (EGP)'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 text-start">Clinician / Duty Slot</th>
                  <th className="py-2 text-end">Appointments</th>
                  <th className="py-2 text-end">Billed (EGP)</th>
                  <th className="py-2 text-end">Collected Net (EGP)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {doctorRevenue.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 font-bold">{locale === 'ar' ? row.display_name_ar : row.display_name_en}</td>
                    <td className="py-2.5 text-end">{row.appointment_count}</td>
                    <td className="py-2.5 text-end">{formatCurrency(row.billed_piastres, 'EGP', locale)}</td>
                    <td className="py-2.5 text-end font-bold text-emerald-700">
                      {formatCurrency(row.collected_piastres, 'EGP', locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
