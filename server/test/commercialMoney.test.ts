import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareMoney, fromMinor, normalizeAmount, priceLines, subtractMoney, toMinor } from '../src/commercial/money.ts'
import {
  CONTRACT_TRANSITIONS,
  INVOICE_TRANSITIONS,
  PAYMENT_TRANSITIONS,
  PROPOSAL_TRANSITIONS,
  assertInvoiceTransition,
  assertPaymentTransition,
  assertProposalTransition,
  balanceStatus,
} from '../src/commercial/transitions.ts'

test('amounts round-trip through minor units without floating point', () => {
  assert.equal(toMinor('0.1') + toMinor('0.2'), toMinor('0.30'))
  assert.equal(fromMinor(toMinor('0.1') + toMinor('0.2')), '0.30')
  assert.equal(normalizeAmount('7'), '7.00')
  assert.equal(normalizeAmount('999999999999.99'), '999999999999.99')
  assert.equal(subtractMoney('100.00', '40.01'), '59.99')
  assert.equal(compareMoney('10.10', '10.1'), 0)
  assert.equal(compareMoney('10.09', '10.1'), -1)
})

test('line pricing rounds half up per line and sums exactly', () => {
  const priced = priceLines([
    { description: 'Half cent up', quantity: '0.125', unitPrice: '0.20' },
    { description: 'Half cent up again', quantity: '1.0005', unitPrice: '10.00' },
    { description: 'Discounted', quantity: '3', unitPrice: '1250.00', discount: '250.00', tax: '100.00' },
  ])
  assert.deepEqual(
    priced.items.map((item) => item.lineTotal),
    ['0.03', '10.01', '3600.00'],
  )
  assert.deepEqual(priced.totals, { subtotal: '3760.04', discount: '250.00', tax: '100.00', total: '3610.04' })
})

test('line pricing rejects zero quantity and discounts larger than the line', () => {
  assert.throws(() => priceLines([{ description: 'Zero', quantity: '0', unitPrice: '1.00' }]), /quantity must be greater than zero/)
  assert.throws(
    () => priceLines([{ description: 'Too much', quantity: '1', unitPrice: '1.00', discount: '1.01' }]),
    /discount cannot exceed/,
  )
  assert.throws(
    () => priceLines([{ description: 'Huge', quantity: '99999999', unitPrice: '999999999999.99' }]),
    /too large/,
  )
})

test('terminal statuses have no outgoing transitions', () => {
  for (const status of ['ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED'] as const) {
    assert.deepEqual(PROPOSAL_TRANSITIONS[status], [])
  }
  for (const status of ['EXPIRED', 'TERMINATED', 'CANCELLED'] as const) assert.deepEqual(CONTRACT_TRANSITIONS[status], [])
  for (const status of ['PAID', 'VOID', 'CANCELLED', 'PARTIALLY_PAID'] as const) assert.deepEqual(INVOICE_TRANSITIONS[status], [])
  for (const status of ['FAILED', 'CANCELLED', 'REFUNDED'] as const) assert.deepEqual(PAYMENT_TRANSITIONS[status], [])
})

test('invalid transitions throw a 409 conflict', () => {
  assert.throws(() => assertProposalTransition('DRAFT', 'ACCEPTED'), (error: { status?: number }) => error.status === 409)
  assert.throws(() => assertInvoiceTransition('ISSUED', 'PAID'), (error: { status?: number }) => error.status === 409)
  assert.throws(() => assertPaymentTransition('REFUNDED', 'SUCCEEDED'), (error: { status?: number }) => error.status === 409)
  assert.doesNotThrow(() => assertPaymentTransition('PENDING', 'SUCCEEDED'))
})

test('invoice status follows the balance only for balance-tracked invoices', () => {
  assert.equal(balanceStatus('ISSUED', { paidMinor: 4000n, dueMinor: 6000n }, false), 'PARTIALLY_PAID')
  assert.equal(balanceStatus('PARTIALLY_PAID', { paidMinor: 10000n, dueMinor: 0n }, false), 'PAID')
  assert.equal(balanceStatus('PAID', { paidMinor: 0n, dueMinor: 10000n }, true), 'OVERDUE')
  assert.equal(balanceStatus('PAID', { paidMinor: 0n, dueMinor: 10000n }, false), 'ISSUED')
  assert.equal(balanceStatus('VOID', { paidMinor: 0n, dueMinor: 0n }, false), 'VOID')
  assert.equal(balanceStatus('DRAFT', { paidMinor: 0n, dueMinor: 0n }, false), 'DRAFT')
})
