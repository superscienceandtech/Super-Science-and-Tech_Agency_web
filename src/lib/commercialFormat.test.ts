import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  commercialStatusLabel,
  currencyTotalsLabel,
  formatDay,
  formatMoney,
  formatQuantity,
  paymentMethodLabel,
} from './commercialFormat.ts'

test('money is formatted from decimal strings without floating point', () => {
  assert.equal(formatMoney('1250.00', 'USD'), 'USD 1,250.00')
  assert.equal(formatMoney('0.3', 'EUR'), 'EUR 0.30')
  assert.equal(formatMoney('999999999999.99', 'BDT'), 'BDT 999,999,999,999.99')
  assert.equal(formatMoney('-40.00', 'USD'), '-USD 40.00')
  assert.equal(formatMoney('12', 'GBP'), 'GBP 12.00')
})

test('malformed or missing amounts are never shown as numbers', () => {
  assert.equal(formatMoney(null, 'USD'), 'Not available')
  assert.equal(formatMoney(undefined, 'USD'), 'Not available')
  assert.equal(formatMoney('1e3', 'USD'), 'Not available')
  assert.equal(formatMoney('12.345', 'USD'), 'Not available')
  assert.equal(formatMoney('NaN', 'USD'), 'Not available')
})

test('quantities drop trailing zeros only', () => {
  assert.equal(formatQuantity('3.0000'), '3')
  assert.equal(formatQuantity('1.5000'), '1.5')
  assert.equal(formatQuantity('0.1250'), '0.125')
  assert.equal(formatQuantity('10'), '10')
})

test('calendar dates are shown as stored, without timezone shifts', () => {
  assert.equal(formatDay('2026-03-01'), '1 Mar 2026')
  assert.equal(formatDay('2026-12-31'), '31 Dec 2026')
  assert.equal(formatDay(null), 'Not set')
  assert.equal(formatDay('2026-03-01T00:00:00Z'), 'Not set')
})

test('status and method labels are readable', () => {
  assert.equal(commercialStatusLabel('PARTIALLY_PAID'), 'Partially paid')
  assert.equal(commercialStatusLabel('PENDING_SIGNATURE'), 'Pending signature')
  assert.equal(commercialStatusLabel('VOID'), 'Void')
  assert.equal(paymentMethodLabel('BANK_TRANSFER'), 'Bank transfer')
  assert.equal(paymentMethodLabel('CARD'), 'Card')
})

test('currency totals stay separate per currency', () => {
  assert.deepEqual(
    currencyTotalsLabel(
      [
        { currency: 'EUR', amount: '10.00', count: 1 },
        { currency: 'USD', amount: '2500.50', count: 3 },
      ],
      ['invoice', 'invoices'],
    ),
    ['EUR 10.00 across 1 invoice', 'USD 2,500.50 across 3 invoices'],
  )
  assert.deepEqual(currencyTotalsLabel([], ['invoice', 'invoices']), [])
})
