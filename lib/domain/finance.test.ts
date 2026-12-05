import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDailyCashClosing,
  computeInvoiceTotals,
  computeOutstandingBalance,
  majorUnitsToPiastres,
  piastresToMajorUnits,
  resolveInvoiceStatus,
} from './finance';

test('monetary conversions preserve exact piastre precision', () => {
  assert.equal(majorUnitsToPiastres(450.75), 45075);
  assert.equal(piastresToMajorUnits(45075), 450.75);
});

test('computeInvoiceTotals calculates subtotal, discount, tax, and total accurately', () => {
  const totals = computeInvoiceTotals(
    [
      { quantity: 1, unitPricePiastres: 50000 }, // 500 EGP
      { quantity: 2, unitPricePiastres: 12550 }, // 251 EGP
    ],
    5100, // 51 EGP discount
    0
  );
  assert.equal(totals.subtotalPiastres, 75100);
  assert.equal(totals.totalPiastres, 70000);
});

test('computeInvoiceTotals rejects discount exceeding subtotal', () => {
  assert.throws(() => {
    computeInvoiceTotals([{ quantity: 1, unitPricePiastres: 10000 }], 15000, 0);
  });
});

test('partial payments, refunds, and outstanding balances reconcile cleanly', () => {
  assert.equal(resolveInvoiceStatus(50000, 20000, 0), 'partially_paid');
  assert.equal(computeOutstandingBalance(50000, 20000, 0), 30000);

  assert.equal(resolveInvoiceStatus(50000, 50000, 0), 'paid');
  assert.equal(computeOutstandingBalance(50000, 50000, 0), 0);

  assert.equal(resolveInvoiceStatus(50000, 50000, 50000), 'refunded');
  assert.equal(computeOutstandingBalance(50000, 50000, 50000), 50000);
});

test('daily cash closing computes expected drawer and variance accurately', () => {
  const closing = computeDailyCashClosing({
    cashCollectedPiastres: 250000,
    cardCollectedPiastres: 180000,
    cashRefundedPiastres: 20000,
    cashExpensesPiastres: 30000,
    actualCountedCashPiastres: 199500,
  });
  assert.equal(closing.expectedCashDrawerPiastres, 200000);
  assert.equal(closing.variancePiastres, -500);
});
