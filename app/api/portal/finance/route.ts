import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, withTransaction } from '@/lib/db/connection';
import { authenticateRequest, hasAnyPermission, hasPermission } from '@/lib/auth/rbac';
import {
  computeDailyCashClosing,
  computeInvoiceTotals,
  resolveInvoiceStatus,
} from '@/lib/domain/finance';
import { computeInsurerAndPatientShares, evaluateCoverageEligibility } from '@/lib/domain/insurance';
import { getCairoTodayIso } from '@/lib/domain/booking';
import { recordAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!hasAnyPermission(user, ['billing:read', 'billing:reconcile'])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const invoices = db
    .prepare(
      `SELECT i.*, p.patient_number, p.full_name as patient_name
       FROM invoices i
       JOIN patients p ON p.id = i.patient_id
       ORDER BY i.issued_at DESC LIMIT 100`
    )
    .all() as Array<{ id: number }>;

  const itemsStmt = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?');
  const payStmt = db.prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY paid_at DESC');
  const refStmt = db.prepare('SELECT * FROM refunds WHERE invoice_id = ? ORDER BY refunded_at DESC');

  const enrichedInvoices = invoices.map((inv) => ({
    ...inv,
    items: itemsStmt.all(inv.id),
    payments: payStmt.all(inv.id),
    refunds: refStmt.all(inv.id),
  }));

  const expenses = db
    .prepare(
      `SELECT e.*, fc.name_en as category_en, fc.name_ar as category_ar
       FROM expenses e
       JOIN financial_categories fc ON fc.id = e.category_id
       ORDER BY e.expense_date DESC, e.id DESC LIMIT 100`
    )
    .all();

  const categories = db.prepare('SELECT * FROM financial_categories ORDER BY kind, code').all();
  const closings = db.prepare('SELECT * FROM daily_cash_closings ORDER BY closing_date DESC LIMIT 30').all();

  const doctorRevenue = db
    .prepare(
      `SELECT d.id, d.display_name_en, d.display_name_ar,
              COUNT(DISTINCT a.id) as appointment_count,
              COALESCE(SUM(i.total_piastres), 0) as billed_piastres,
              COALESCE(SUM(i.paid_piastres - i.refunded_piastres), 0) as collected_piastres
       FROM doctors d
       LEFT JOIN appointments a ON a.doctor_id = d.id
       LEFT JOIN invoices i ON i.appointment_id = a.id AND i.currency = 'EGP' AND i.status != 'void'
       GROUP BY d.id`
    )
    .all();

  const today = getCairoTodayIso();
  const todayCashRow = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN amount_piastres ELSE 0 END), 0) as cash_collected,
         COALESCE(SUM(CASE WHEN payment_method = 'card' THEN amount_piastres ELSE 0 END), 0) as card_collected
       FROM payments WHERE date(paid_at) = ? AND currency = 'EGP'`
    )
    .get(today) as { cash_collected: number; card_collected: number };

  const todayRefundRow = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN refund_method = 'cash' THEN amount_piastres ELSE 0 END), 0) as cash_refunded
       FROM refunds WHERE date(refunded_at) = ?`
    )
    .get(today) as { cash_refunded: number };

  const todayExpRow = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN amount_piastres ELSE 0 END), 0) as cash_expenses
       FROM expenses WHERE expense_date = ? AND currency = 'EGP'`
    )
    .get(today) as { cash_expenses: number };

  return NextResponse.json({
    invoices: enrichedInvoices,
    expenses,
    categories,
    closings,
    doctorRevenue,
    todaySummary: {
      date: today,
      cashCollectedPiastres: todayCashRow.cash_collected,
      cardCollectedPiastres: todayCashRow.card_collected,
      cashRefundedPiastres: todayRefundRow.cash_refunded,
      cashExpensesPiastres: todayExpRow.cash_expenses,
    },
  });
}

const FinanceActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_invoice'),
    patientId: z.number().int().positive(),
    appointmentId: z.number().int().positive().optional(),
    encounterId: z.number().int().positive().optional(),
    patientPolicyId: z.number().int().positive().optional(),
    currency: z.enum(['EGP', 'USD', 'EUR', 'GBP']).default('EGP'),
    exchangeRateToEgp: z.number().positive().default(1),
    discountPiastres: z.number().int().min(0).default(0),
    discountReason: z.string().max(200).optional(),
    taxPiastres: z.number().int().min(0).default(0),
    items: z
      .array(
        z.object({
          serviceId: z.number().int().positive().optional(),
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
    invoiceId: z.number().int().positive(),
    payerType: z.enum(['patient', 'insurer', 'tpa']).default('patient'),
    paymentMethod: z.enum(['cash', 'card', 'bank_transfer', 'insurer_settlement']),
    amountPiastres: z.number().int().positive(),
    referenceNote: z.string().max(200).optional(),
  }),
  z.object({
    action: z.literal('record_refund'),
    invoiceId: z.number().int().positive(),
    paymentId: z.number().int().positive().optional(),
    amountPiastres: z.number().int().positive(),
    refundMethod: z.enum(['cash', 'card_reversal', 'bank_transfer']),
    reason: z.string().min(3).max(300),
  }),
  z.object({
    action: z.literal('record_expense'),
    categoryId: z.number().int().positive(),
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
  const db = getDb();
  const user = authenticateRequest(db, req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = FinanceActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid financial payload', issues: parsed.error.issues }, { status: 400 });
  }

  const p = parsed.data;

  if (p.action === 'create_invoice') {
    if (!hasPermission(user, 'billing:write')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (p.discountPiastres > 0 && !hasPermission(user, 'billing:refund')) {
      return NextResponse.json(
        { error: 'Discount authorization requires Clinic Manager, Accountant, or Super Admin role.' },
        { status: 403 }
      );
    }

    try {
      const inv = withTransaction(db, () => {
        const totals = computeInvoiceTotals(p.items, p.discountPiastres, p.taxPiastres);
        let insurerPortionPiastres = 0;
        let patientPortionPiastres = totals.totalPiastres;

        if (p.patientPolicyId) {
          const policy = db
            .prepare(
              `SELECT pp.*, ip.approval_status, ip.billing_mode,
                      (SELECT is_eligible FROM eligibility_checks ec WHERE ec.patient_policy_id = pp.id ORDER BY ec.id DESC LIMIT 1) as latest_eligible,
                      (SELECT requires_preauth FROM insurance_plans ipl WHERE ipl.id = pp.plan_id) as requires_preauth,
                      (SELECT status FROM authorisations au WHERE au.patient_policy_id = pp.id ORDER BY au.id DESC LIMIT 1) as latest_auth_status
               FROM patient_policies pp
               JOIN insurance_providers ip ON ip.id = pp.provider_id
               WHERE pp.id = ? AND pp.patient_id = ?`
            )
            .get(p.patientPolicyId, p.patientId) as
            | {
                patient_share_pct: number;
                deductible_piastres: number;
                coverage_limit_piastres: number | null;
                card_attachment_id: number | null;
                approval_status: 'pending_approval' | 'approved' | 'suspended' | 'expired';
                billing_mode: 'direct_billing' | 'reimbursement' | 'both';
                latest_eligible: number | null;
                requires_preauth: number | null;
                latest_auth_status: 'pending' | 'approved' | 'partially_approved' | 'rejected' | 'expired' | null;
              }
            | undefined;

          if (policy) {
            const evalResult = evaluateCoverageEligibility({
              hasCardUpload: Boolean(policy.card_attachment_id),
              providerApprovalStatus: policy.approval_status,
              billingMode: policy.billing_mode,
              latestEligibilityIsEligible: policy.latest_eligible === 1 ? true : policy.latest_eligible === 0 ? false : null,
              requiresPreauth: policy.requires_preauth === 1,
              authorisationStatus: policy.latest_auth_status,
            });
            const shares = computeInsurerAndPatientShares({
              totalPiastres: totals.totalPiastres,
              patientSharePct: policy.patient_share_pct,
              deductiblePiastres: policy.deductible_piastres,
              coverageLimitPiastres: policy.coverage_limit_piastres,
              isCoveredForDirectBilling: evalResult.coveredForDirectBilling,
            });
            insurerPortionPiastres = shares.insurerPortionPiastres;
            patientPortionPiastres = shares.patientPortionPiastres;
          }
        }

        const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
        const seq = (db.prepare('SELECT COUNT(*) as cnt FROM invoices').get() as { cnt: number }).cnt + 1;
        const invoiceNumber = `INV-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;
        const status = totals.totalPiastres === 0 ? 'paid' : 'issued';

        const res = db
          .prepare(
            `INSERT INTO invoices (invoice_number, branch_id, patient_id, appointment_id, encounter_id, patient_policy_id, currency, exchange_rate_to_egp, subtotal_piastres, discount_piastres, discount_authorized_by, discount_reason, tax_piastres, total_piastres, insurer_portion_piastres, patient_portion_piastres, status, issued_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            invoiceNumber,
            branch.id,
            p.patientId,
            p.appointmentId ?? null,
            p.encounterId ?? null,
            p.patientPolicyId ?? null,
            p.currency,
            p.exchangeRateToEgp,
            totals.subtotalPiastres,
            totals.discountPiastres,
            p.discountPiastres > 0 ? user.id : null,
            p.discountReason ?? null,
            totals.taxPiastres,
            totals.totalPiastres,
            insurerPortionPiastres,
            patientPortionPiastres,
            status,
            user.id
          );

        const invoiceId = Number(res.lastInsertRowid);
        for (const item of p.items) {
          db.prepare(
            `INSERT INTO invoice_items (invoice_id, service_id, item_type, description, quantity, unit_price_piastres, line_total_piastres)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(
            invoiceId,
            item.serviceId ?? null,
            item.itemType,
            item.description.trim(),
            item.quantity,
            item.unitPricePiastres,
            item.quantity * item.unitPricePiastres
          );
        }

        recordAuditLog(db, {
          user,
          action: 'INVOICE_CREATED',
          entityType: 'invoice',
          entityId: invoiceId,
          summary: `Issued ${invoiceNumber} total=${totals.totalPiastres} minor units (${p.currency})`,
        });
        return { invoiceId, invoiceNumber };
      });
      return NextResponse.json(inv, { status: 201 });
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : 'Invoice failed' }, { status: 400 });
    }
  }

  if (p.action === 'record_payment') {
    if (!hasPermission(user, 'billing:write')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const res = withTransaction(db, () => {
      const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(p.invoiceId) as
        | {
            id: number;
            invoice_number: string;
            currency: string;
            total_piastres: number;
            paid_piastres: number;
            refunded_piastres: number;
            status: string;
          }
        | undefined;
      if (!inv) return { status: 404 as const, error: 'Invoice not found' };
      if (inv.status === 'void') return { status: 400 as const, error: 'Cannot pay a void invoice' };

      const receiptNumber = `RCP-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      db.prepare(
        `INSERT INTO payments (receipt_number, invoice_id, payer_type, payment_method, amount_piastres, currency, reference_note, received_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        receiptNumber,
        inv.id,
        p.payerType,
        p.paymentMethod,
        p.amountPiastres,
        inv.currency,
        p.referenceNote ?? null,
        user.id
      );

      const newPaid = inv.paid_piastres + p.amountPiastres;
      const nextStatus = resolveInvoiceStatus(inv.total_piastres, newPaid, inv.refunded_piastres);
      db.prepare(`UPDATE invoices SET paid_piastres = ?, status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        newPaid,
        nextStatus,
        inv.id
      );

      recordAuditLog(db, {
        user,
        action: 'PAYMENT_RECORDED',
        entityType: 'invoice',
        entityId: inv.id,
        summary: `Receipt ${receiptNumber}: +${p.amountPiastres} (${p.paymentMethod}) on ${inv.invoice_number}`,
      });
      return { status: 201 as const, receiptNumber, invoiceStatus: nextStatus };
    });

    if ('error' in res) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json(res, { status: 201 });
  }

  if (p.action === 'record_refund') {
    if (!hasPermission(user, 'billing:refund')) {
      return NextResponse.json({ error: 'Forbidden: refund authorization required' }, { status: 403 });
    }
    const res = withTransaction(db, () => {
      const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(p.invoiceId) as
        | {
            id: number;
            invoice_number: string;
            total_piastres: number;
            paid_piastres: number;
            refunded_piastres: number;
          }
        | undefined;
      if (!inv) return { status: 404 as const, error: 'Invoice not found' };
      const netPaid = inv.paid_piastres - inv.refunded_piastres;
      if (p.amountPiastres > netPaid) {
        return { status: 400 as const, error: 'Refund exceeds net paid amount on invoice' };
      }
      const refundNumber = `RFD-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      db.prepare(
        `INSERT INTO refunds (refund_number, invoice_id, payment_id, amount_piastres, refund_method, reason, authorized_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        refundNumber,
        inv.id,
        p.paymentId ?? null,
        p.amountPiastres,
        p.refundMethod,
        p.reason.trim(),
        user.id
      );
      const newRefunded = inv.refunded_piastres + p.amountPiastres;
      const nextStatus = resolveInvoiceStatus(inv.total_piastres, inv.paid_piastres, newRefunded);
      db.prepare(
        `UPDATE invoices SET refunded_piastres = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(newRefunded, nextStatus, inv.id);

      recordAuditLog(db, {
        user,
        action: 'REFUND_ISSUED',
        entityType: 'invoice',
        entityId: inv.id,
        summary: `Refund ${refundNumber}: -${p.amountPiastres} (${p.reason}) on ${inv.invoice_number}`,
      });
      return { status: 201 as const, refundNumber };
    });

    if ('error' in res) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json(res, { status: 201 });
  }

  if (p.action === 'record_expense') {
    if (!hasPermission(user, 'expenses:write')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
    const res = db
      .prepare(
        `INSERT INTO expenses (branch_id, category_id, vendor_name, description, amount_piastres, currency, payment_method, expense_date, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        branch.id,
        p.categoryId,
        p.vendorName.trim(),
        p.description.trim(),
        p.amountPiastres,
        p.currency,
        p.paymentMethod,
        p.expenseDate,
        user.id
      );
    recordAuditLog(db, {
      user,
      action: 'EXPENSE_RECORDED',
      entityType: 'expense',
      entityId: Number(res.lastInsertRowid),
      summary: `Expense ${p.amountPiastres} ${p.currency} to ${p.vendorName}`,
    });
    return NextResponse.json({ expenseId: Number(res.lastInsertRowid) }, { status: 201 });
  }

  if (!hasPermission(user, 'billing:reconcile')) {
    return NextResponse.json({ error: 'Forbidden: financial reconciliation permission required' }, { status: 403 });
  }

  try {
    const closing = withTransaction(db, () => {
      const branch = db.prepare('SELECT id FROM branches LIMIT 1').get() as { id: number };
      const payRow = db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN amount_piastres ELSE 0 END), 0) as cash_collected,
             COALESCE(SUM(CASE WHEN payment_method = 'card' THEN amount_piastres ELSE 0 END), 0) as card_collected
           FROM payments WHERE date(paid_at) = ? AND currency = 'EGP'`
        )
        .get(p.closingDate) as { cash_collected: number; card_collected: number };
      const refRow = db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN refund_method = 'cash' THEN amount_piastres ELSE 0 END), 0) as cash_refunded
           FROM refunds WHERE date(refunded_at) = ?`
        )
        .get(p.closingDate) as { cash_refunded: number };
      const expRow = db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN amount_piastres ELSE 0 END), 0) as cash_expenses
           FROM expenses WHERE expense_date = ? AND currency = 'EGP'`
        )
        .get(p.closingDate) as { cash_expenses: number };

      const calc = computeDailyCashClosing({
        cashCollectedPiastres: payRow.cash_collected,
        cardCollectedPiastres: payRow.card_collected,
        cashRefundedPiastres: refRow.cash_refunded,
        cashExpensesPiastres: expRow.cash_expenses,
        actualCountedCashPiastres: p.actualCountedCashPiastres,
      });

      db.prepare(
        `INSERT INTO daily_cash_closings (branch_id, closing_date, cash_collected_piastres, card_collected_piastres, cash_refunded_piastres, cash_expenses_piastres, expected_cash_drawer_piastres, actual_counted_cash_piastres, variance_piastres, notes, closed_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        branch.id,
        p.closingDate,
        calc.cashCollectedPiastres,
        calc.cardCollectedPiastres,
        calc.cashRefundedPiastres,
        calc.cashExpensesPiastres,
        calc.expectedCashDrawerPiastres,
        calc.actualCountedCashPiastres,
        calc.variancePiastres,
        p.notes ?? null,
        user.id
      );

      recordAuditLog(db, {
        user,
        action: 'DAILY_CASH_CLOSED',
        entityType: 'daily_cash_closing',
        entityId: p.closingDate,
        summary: `Closed cash drawer for ${p.closingDate}: variance=${calc.variancePiastres} piastres`,
      });
      return calc;
    });
    return NextResponse.json({ closing }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Daily closing already exists or failed' },
      { status: 409 }
    );
  }
}
