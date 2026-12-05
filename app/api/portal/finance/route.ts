import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest, hasAnyPermission, hasPermission } from '@/lib/auth/rbac';
import { computeInvoiceTotals } from '@/lib/domain/finance';
import { computeInsurerAndPatientShares, evaluateCoverageEligibility } from '@/lib/domain/insurance';
import { getCairoTodayIso } from '@/lib/domain/booking';
import { loadDefaultBranchId } from '@/lib/public-data';
import { recordAuditLog } from '@/lib/audit';
import { handleApiError, jsonNoStore } from '@/lib/security';

function toCairoIsoDate(ts: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ts));
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasAnyPermission(auth.user, ['billing:read', 'billing:reconcile'])) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const admin = getSupabaseAdminClient();
    const today = getCairoTodayIso();

    const [
      { data: invoiceRows, error: invErr },
      { data: expenseRows },
      { data: categories },
      { data: closings },
      { data: doctorRows },
      { data: apptsWithDoctors },
      { data: recentPayments },
      { data: recentRefunds },
      { data: todayExpRows },
    ] = await Promise.all([
      admin
        .from('invoices')
        .select(
          `*,
           patients!inner(patient_number, full_name),
           invoice_items(*),
           payments(*),
           refunds(*)`
        )
        .order('issued_at', { ascending: false })
        .limit(100),
      admin
        .from('expenses')
        .select('*, financial_categories!inner(name_en, name_ar)')
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(100),
      admin.from('financial_categories').select('*').order('kind').order('code'),
      admin.from('daily_reconciliations').select('*').order('closing_date', { ascending: false }).limit(30),
      admin.from('doctors').select('id, display_name_en, display_name_ar').order('display_name_en'),
      admin.from('appointments').select('id, doctor_id'),
      admin
        .from('payments')
        .select('amount_piastres, payment_method, paid_at')
        .eq('currency', 'EGP')
        .gte('paid_at', new Date(Date.now() - 48 * 3600 * 1000).toISOString()),
      admin
        .from('refunds')
        .select('amount_piastres, refund_method, refunded_at')
        .gte('refunded_at', new Date(Date.now() - 48 * 3600 * 1000).toISOString()),
      admin
        .from('expenses')
        .select('amount_piastres, payment_method')
        .eq('expense_date', today)
        .eq('currency', 'EGP'),
    ]);

    if (invErr) {
      return jsonNoStore({ error: invErr.message }, { status: 500 });
    }

    const invoices = (invoiceRows ?? []).map((inv) => {
      const p = inv.patients as unknown as { patient_number: string; full_name: string };
      return {
        ...inv,
        patient_number: p.patient_number,
        patient_name: p.full_name,
        items: (inv.invoice_items as unknown[]) ?? [],
        payments: (inv.payments as unknown[]) ?? [],
        refunds: (inv.refunds as unknown[]) ?? [],
      };
    });

    const expenses = (expenseRows ?? []).map((ex) => {
      const fc = ex.financial_categories as unknown as { name_en: string; name_ar: string };
      return {
        ...ex,
        category_en: fc.name_en,
        category_ar: fc.name_ar,
      };
    });

    const apptDocMap = new Map<string, string>();
    const docApptCount = new Map<string, number>();
    for (const a of apptsWithDoctors ?? []) {
      apptDocMap.set(a.id, a.doctor_id);
      docApptCount.set(a.doctor_id, (docApptCount.get(a.doctor_id) ?? 0) + 1);
    }

    const docBilled = new Map<string, number>();
    const docCollected = new Map<string, number>();
    for (const inv of invoices) {
      if (!inv.appointment_id || inv.currency !== 'EGP' || inv.status === 'void') continue;
      const docId = apptDocMap.get(inv.appointment_id);
      if (!docId) continue;
      docBilled.set(docId, (docBilled.get(docId) ?? 0) + Number(inv.total_piastres ?? 0));
      const net = Number(inv.paid_piastres ?? 0) - Number(inv.refunded_piastres ?? 0);
      docCollected.set(docId, (docCollected.get(docId) ?? 0) + net);
    }

    const doctorRevenue = (doctorRows ?? []).map((d) => ({
      id: d.id,
      display_name_en: d.display_name_en,
      display_name_ar: d.display_name_ar,
      appointment_count: docApptCount.get(d.id) ?? 0,
      billed_piastres: docBilled.get(d.id) ?? 0,
      collected_piastres: docCollected.get(d.id) ?? 0,
    }));

    const todayPayments = (recentPayments ?? []).filter((p) => toCairoIsoDate(p.paid_at) === today);
    const cashCollectedPiastres = todayPayments
      .filter((p) => p.payment_method === 'cash')
      .reduce((s, p) => s + Number(p.amount_piastres ?? 0), 0);
    const cardCollectedPiastres = todayPayments
      .filter((p) => p.payment_method === 'card')
      .reduce((s, p) => s + Number(p.amount_piastres ?? 0), 0);

    const cashRefundedPiastres = (recentRefunds ?? [])
      .filter((r) => r.refund_method === 'cash' && toCairoIsoDate(r.refunded_at) === today)
      .reduce((s, r) => s + Number(r.amount_piastres ?? 0), 0);

    const cashExpensesPiastres = (todayExpRows ?? [])
      .filter((ex) => ex.payment_method === 'cash')
      .reduce((s, ex) => s + Number(ex.amount_piastres ?? 0), 0);

    return jsonNoStore({
      invoices,
      expenses,
      categories: categories ?? [],
      closings: closings ?? [],
      doctorRevenue,
      todaySummary: {
        date: today,
        cashCollectedPiastres,
        cardCollectedPiastres,
        cashRefundedPiastres,
        cashExpensesPiastres,
      },
    });
  } catch (err) {
    return handleApiError(err, 'Unable to load financial records');
  }
}

const FinanceActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_invoice'),
    patientId: z.string().uuid(),
    appointmentId: z.string().uuid().optional(),
    encounterId: z.string().uuid().optional(),
    patientPolicyId: z.string().uuid().optional(),
    currency: z.enum(['EGP', 'USD', 'EUR', 'GBP']).default('EGP'),
    exchangeRateToEgp: z.number().positive().default(1),
    discountPiastres: z.number().int().min(0).default(0),
    discountReason: z.string().max(200).optional(),
    taxPiastres: z.number().int().min(0).default(0),
    items: z
      .array(
        z.object({
          serviceId: z.string().uuid().optional(),
          itemType: z.enum(['consultation', 'service', 'laboratory', 'medication', 'other']),
          description: z.string().min(2).max(200),
          quantity: z.number().int().positive(),
          unitPricePiastres: z.number().int().min(0),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal('record_payment'),
    invoiceId: z.string().uuid(),
    payerType: z.enum(['patient', 'insurer', 'tpa']).default('patient'),
    paymentMethod: z.enum(['cash', 'card', 'bank_transfer', 'insurer_settlement']),
    amountPiastres: z.number().int().positive(),
    referenceNote: z.string().max(200).optional(),
  }),
  z.object({
    action: z.literal('record_refund'),
    invoiceId: z.string().uuid(),
    paymentId: z.string().uuid().optional(),
    amountPiastres: z.number().int().positive(),
    refundMethod: z.enum(['cash', 'card_reversal', 'bank_transfer']),
    reason: z.string().min(3).max(300),
  }),
  z.object({
    action: z.literal('record_expense'),
    categoryId: z.string().uuid(),
    vendorName: z.string().min(2).max(160),
    description: z.string().min(2).max(300),
    amountPiastres: z.number().int().positive(),
    currency: z.enum(['EGP', 'USD', 'EUR', 'GBP']).default('EGP'),
    paymentMethod: z.enum(['cash', 'bank_transfer', 'card']),
    expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    action: z.literal('close_daily_cash'),
    closingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    actualCountedCashPiastres: z.number().int().min(0),
    notes: z.string().max(400).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });

    const parsed = FinanceActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore({ error: 'Invalid financial payload', issues: parsed.error.issues }, { status: 400 });
    }

    const p = parsed.data;
    const admin = getSupabaseAdminClient();

    if (p.action === 'create_invoice') {
      if (!hasPermission(auth.user, 'billing:write')) {
        return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      }
      if (p.discountPiastres > 0 && !hasPermission(auth.user, 'billing:refund')) {
        return jsonNoStore(
          { error: 'Discount authorization requires Clinic Manager, Accountant, or Super Admin role.' },
          { status: 403 }
        );
      }

      const totals = computeInvoiceTotals(p.items, p.discountPiastres, p.taxPiastres);
      let insurerPortionPiastres = 0;

      if (p.patientPolicyId) {
        const { data: policy } = await admin
          .from('patient_insurance_policies')
          .select(
            `*,
             insurance_providers!inner(approval_status, billing_mode),
             insurance_plans(requires_preauth)`
          )
          .eq('id', p.patientPolicyId)
          .eq('patient_id', p.patientId)
          .maybeSingle();

        if (policy) {
          const [{ data: latestElig }, { data: latestAuth }] = await Promise.all([
            admin
              .from('eligibility_checks')
              .select('is_eligible')
              .eq('patient_policy_id', policy.id)
              .order('verification_date', { ascending: false })
              .limit(1)
              .maybeSingle(),
            admin
              .from('authorizations')
              .select('status')
              .eq('patient_policy_id', policy.id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle(),
          ]);

          const provider = policy.insurance_providers as unknown as {
            approval_status: 'pending_approval' | 'approved' | 'suspended' | 'expired';
            billing_mode: 'direct_billing' | 'reimbursement' | 'both';
          };
          const plan = policy.insurance_plans as unknown as { requires_preauth?: boolean } | null;

          const evalResult = evaluateCoverageEligibility({
            hasCardUpload: Boolean(policy.card_attachment_id),
            providerApprovalStatus: provider.approval_status,
            billingMode: provider.billing_mode,
            latestEligibilityIsEligible: latestElig ? Boolean(latestElig.is_eligible) : null,
            requiresPreauth: Boolean(plan?.requires_preauth),
            authorisationStatus: (latestAuth?.status as
              | 'pending'
              | 'approved'
              | 'partially_approved'
              | 'rejected'
              | 'expired'
              | undefined) ?? null,
          });
          const shares = computeInsurerAndPatientShares({
            totalPiastres: totals.totalPiastres,
            patientSharePct: policy.patient_share_pct,
            deductiblePiastres: Number(policy.deductible_piastres ?? 0),
            coverageLimitPiastres: policy.coverage_limit_piastres !== null ? Number(policy.coverage_limit_piastres) : null,
            isCoveredForDirectBilling: evalResult.coveredForDirectBilling,
          });
          insurerPortionPiastres = shares.insurerPortionPiastres;
        }
      }

      const branchId = auth.user.branch_id ?? (await loadDefaultBranchId(admin));
      const { data: invRpc, error: invErr } = await admin.rpc('create_invoice_atomic', {
        p_branch_id: branchId,
        p_patient_id: p.patientId,
        p_appointment_id: p.appointmentId ?? null,
        p_currency: p.currency,
        p_discount_piastres: totals.discountPiastres,
        p_tax_piastres: totals.taxPiastres,
        p_insurance_portion_piastres: insurerPortionPiastres,
        p_items: p.items.map((it) => ({
          serviceId: it.serviceId ?? '',
          itemType: it.itemType,
          description: it.description.trim(),
          quantity: it.quantity,
          unitPricePiastres: it.unitPricePiastres,
        })),
        p_issued_by: auth.user.id,
      });

      if (invErr || !invRpc) {
        return jsonNoStore({ error: invErr?.message || 'Unable to issue invoice' }, { status: 400 });
      }

      const resInv = invRpc as { invoiceId: string; invoiceNumber: string };
      if (p.patientPolicyId || p.encounterId || p.discountReason || p.exchangeRateToEgp !== 1 || totals.totalPiastres === 0) {
        await admin
          .from('invoices')
          .update({
            patient_policy_id: p.patientPolicyId ?? null,
            encounter_id: p.encounterId ?? null,
            discount_reason: p.discountReason ?? null,
            exchange_rate_to_egp: p.exchangeRateToEgp,
            status: totals.totalPiastres === 0 ? 'paid' : 'issued',
          })
          .eq('id', resInv.invoiceId);
      }

      await recordAuditLog({
        user: auth.user,
        action: 'INVOICE_CREATED',
        entityType: 'invoice',
        entityId: resInv.invoiceId,
        summary: `Issued ${resInv.invoiceNumber} total=${totals.totalPiastres} minor units (${p.currency})`,
      });

      return jsonNoStore(resInv, { status: 201 });
    }

    if (p.action === 'record_payment') {
      if (!hasPermission(auth.user, 'billing:write')) {
        return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      }
      const { data: payRpc, error: payErr } = await admin.rpc('record_payment_atomic', {
        p_invoice_id: p.invoiceId,
        p_payer_type: p.payerType,
        p_payment_method: p.paymentMethod,
        p_amount_piastres: p.amountPiastres,
        p_reference_note: p.referenceNote ?? null,
        p_received_by: auth.user.id,
      });

      if (payErr || !payRpc) {
        return jsonNoStore({ error: payErr?.message || 'Unable to record payment' }, { status: 400 });
      }

      const result = payRpc as { paymentId: string; receiptNumber: string; invoiceStatus: string };
      await recordAuditLog({
        user: auth.user,
        action: 'PAYMENT_RECORDED',
        entityType: 'invoice',
        entityId: p.invoiceId,
        summary: `Receipt ${result.receiptNumber}: +${p.amountPiastres} (${p.paymentMethod})`,
      });
      return jsonNoStore(result, { status: 201 });
    }

    if (p.action === 'record_refund') {
      if (!hasPermission(auth.user, 'billing:refund')) {
        return jsonNoStore({ error: 'Forbidden: refund authorization required' }, { status: 403 });
      }
      const { data: rfdRpc, error: rfdErr } = await admin.rpc('record_refund_atomic', {
        p_invoice_id: p.invoiceId,
        p_amount_piastres: p.amountPiastres,
        p_refund_method: p.refundMethod,
        p_reason: p.reason.trim(),
        p_approved_by: auth.user.id,
        p_processed_by: auth.user.id,
      });

      if (rfdErr || !rfdRpc) {
        return jsonNoStore({ error: rfdErr?.message || 'Unable to record refund' }, { status: 400 });
      }

      const result = rfdRpc as { refundId: string; refundNumber: string; invoiceStatus: string };
      await recordAuditLog({
        user: auth.user,
        action: 'REFUND_ISSUED',
        entityType: 'invoice',
        entityId: p.invoiceId,
        summary: `Refund ${result.refundNumber}: -${p.amountPiastres} (${p.reason})`,
      });
      return jsonNoStore(result, { status: 201 });
    }

    if (p.action === 'record_expense') {
      if (!hasPermission(auth.user, 'expenses:write')) {
        return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
      }
      const branchId = auth.user.branch_id ?? (await loadDefaultBranchId(admin));
      const { data: exp, error: expErr } = await admin
        .from('expenses')
        .insert({
          branch_id: branchId,
          category_id: p.categoryId,
          vendor_name: p.vendorName.trim(),
          description: p.description.trim(),
          amount_piastres: p.amountPiastres,
          currency: p.currency,
          payment_method: p.paymentMethod,
          expense_date: p.expenseDate,
          recorded_by: auth.user.id,
        })
        .select('id')
        .single();

      if (expErr || !exp) {
        return jsonNoStore({ error: expErr?.message || 'Unable to record expense' }, { status: 400 });
      }

      await admin.from('financial_transactions').insert({
        branch_id: branchId,
        tx_type: 'expense',
        direction: 'outflow',
        payment_method: p.paymentMethod,
        amount_piastres: p.amountPiastres,
        currency: p.currency,
        expense_id: exp.id,
        recorded_by: auth.user.id,
      });

      await recordAuditLog({
        user: auth.user,
        action: 'EXPENSE_RECORDED',
        entityType: 'expense',
        entityId: exp.id,
        summary: `Expense ${p.amountPiastres} ${p.currency} to ${p.vendorName}`,
      });
      return jsonNoStore({ expenseId: exp.id }, { status: 201 });
    }

    if (!hasPermission(auth.user, 'billing:reconcile')) {
      return jsonNoStore({ error: 'Forbidden: financial reconciliation permission required' }, { status: 403 });
    }

    const branchId = auth.user.branch_id ?? (await loadDefaultBranchId(admin));
    const { data: closeRpc, error: closeErr } = await admin.rpc('close_daily_cash_atomic', {
      p_branch_id: branchId,
      p_reconciliation_date: p.closingDate,
      p_counted_cash_piastres: p.actualCountedCashPiastres,
      p_notes: p.notes ?? null,
      p_closed_by: auth.user.id,
    });

    if (closeErr || !closeRpc) {
      return jsonNoStore({ error: closeErr?.message || 'Daily closing failed' }, { status: 409 });
    }

    const closing = closeRpc as {
      reconciliationId: string;
      expectedCashPiastres: number;
      countedCashPiastres: number;
      variancePiastres: number;
    };

    await recordAuditLog({
      user: auth.user,
      action: 'DAILY_CASH_CLOSED',
      entityType: 'daily_reconciliation',
      entityId: closing.reconciliationId,
      summary: `Closed cash drawer for ${p.closingDate}: variance=${closing.variancePiastres} piastres`,
    });

    return jsonNoStore({ closing }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'Unable to process financial request');
  }
}
