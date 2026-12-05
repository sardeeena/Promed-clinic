export interface InvoiceLineInput {
  quantity: number;
  unitPricePiastres: number;
}

export interface InvoiceTotalsResult {
  subtotalPiastres: number;
  discountPiastres: number;
  taxPiastres: number;
  totalPiastres: number;
}

export function majorUnitsToPiastres(amount: number): number {
  if (!Number.isFinite(amount)) throw new Error('Invalid monetary amount');
  return Math.round(amount * 100);
}

export function piastresToMajorUnits(piastres: number): number {
  return Number((piastres / 100).toFixed(2));
}

export function formatCurrency(piastres: number, currency = 'EGP', locale: 'ar' | 'en' = 'en'): string {
  const major = piastres / 100;
  try {
    return new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${major.toFixed(2)} ${currency}`;
  }
}

export function computeInvoiceTotals(
  items: InvoiceLineInput[],
  discountPiastres = 0,
  taxPiastres = 0
): InvoiceTotalsResult {
  let subtotalPiastres = 0;
  for (const item of items) {
    if (item.quantity <= 0 || !Number.isInteger(item.quantity)) {
      throw new Error('Invoice item quantity must be a positive integer');
    }
    if (item.unitPricePiastres < 0 || !Number.isInteger(item.unitPricePiastres)) {
      throw new Error('Invoice unit price must be a non-negative integer in minor units');
    }
    subtotalPiastres += item.quantity * item.unitPricePiastres;
  }

  if (discountPiastres < 0 || !Number.isInteger(discountPiastres)) {
    throw new Error('Discount must be a non-negative integer in minor units');
  }
  if (discountPiastres > subtotalPiastres) {
    throw new Error('Discount cannot exceed subtotal');
  }
  if (taxPiastres < 0 || !Number.isInteger(taxPiastres)) {
    throw new Error('Tax must be a non-negative integer in minor units');
  }

  const totalPiastres = subtotalPiastres - discountPiastres + taxPiastres;
  return {
    subtotalPiastres,
    discountPiastres,
    taxPiastres,
    totalPiastres,
  };
}

export function resolveInvoiceStatus(
  totalPiastres: number,
  paidPiastres: number,
  refundedPiastres: number
): 'issued' | 'partially_paid' | 'paid' | 'refunded' {
  const netPaid = paidPiastres - refundedPiastres;
  if (refundedPiastres > 0 && netPaid <= 0) return 'refunded';
  if (totalPiastres === 0 || netPaid >= totalPiastres) return 'paid';
  if (netPaid > 0) return 'partially_paid';
  return 'issued';
}

export function computeOutstandingBalance(
  totalPiastres: number,
  paidPiastres: number,
  refundedPiastres: number
): number {
  const netPaid = paidPiastres - refundedPiastres;
  return Math.max(0, totalPiastres - netPaid);
}

export interface DailyClosingCalculation {
  cashCollectedPiastres: number;
  cardCollectedPiastres: number;
  cashRefundedPiastres: number;
  cashExpensesPiastres: number;
  expectedCashDrawerPiastres: number;
  actualCountedCashPiastres: number;
  variancePiastres: number;
}

export function computeDailyCashClosing(input: {
  cashCollectedPiastres: number;
  cardCollectedPiastres: number;
  cashRefundedPiastres: number;
  cashExpensesPiastres: number;
  actualCountedCashPiastres: number;
}): DailyClosingCalculation {
  const expectedCashDrawerPiastres =
    input.cashCollectedPiastres - input.cashRefundedPiastres - input.cashExpensesPiastres;
  const variancePiastres = input.actualCountedCashPiastres - expectedCashDrawerPiastres;
  return {
    ...input,
    expectedCashDrawerPiastres,
    variancePiastres,
  };
}
