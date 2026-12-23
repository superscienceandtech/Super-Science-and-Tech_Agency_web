import { validationError } from '../validation/errors.ts'
import type { LineItem, Totals } from './types.ts'

/**
 * Exact decimal arithmetic on scaled BigInt values. Amounts have 2 decimal places and
 * quantities 4. Rounding is half away from zero, matching PostgreSQL round(numeric, 2),
 * which the line-total CHECK constraints use.
 */
export const AMOUNT_PATTERN = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/
export const QUANTITY_PATTERN = /^(0|[1-9]\d{0,7})(\.\d{1,4})?$/

const AMOUNT_SCALE = 2
const QUANTITY_SCALE = 4
/** Largest single amount accepted: 999,999,999,999.99 */
export const MAX_AMOUNT_MINOR = 99_999_999_999_999n

export function toScaled(value: string, scale: number): bigint {
  const [whole, fraction = ''] = value.split('.')
  if (fraction.length > scale) throw new Error('Too many decimal places.')
  return BigInt(`${whole}${fraction.padEnd(scale, '0')}`)
}

export function fromScaled(value: bigint, scale: number): string {
  const negative = value < 0n
  const digits = (negative ? -value : value).toString().padStart(scale + 1, '0')
  return `${negative ? '-' : ''}${digits.slice(0, -scale)}.${digits.slice(-scale)}`
}

export function toMinor(amount: string): bigint {
  return toScaled(amount, AMOUNT_SCALE)
}

export function fromMinor(minor: bigint): string {
  return fromScaled(minor, AMOUNT_SCALE)
}

export function normalizeAmount(amount: string): string {
  return fromMinor(toMinor(amount))
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  const half = denominator / 2n
  return numerator >= 0n ? (numerator + half) / denominator : -((-numerator + half) / denominator)
}

export type LineInput = {
  description: string
  quantity: string
  unitPrice: string
  discount?: string
  tax?: string
}

export type PricedDocument = { items: LineItem[]; totals: Totals }

/** Computes every line total and document total on the server. Browser totals are never read. */
export function priceLines(lines: readonly LineInput[]): PricedDocument {
  let subtotal = 0n
  let discountTotal = 0n
  let taxTotal = 0n
  const items = lines.map((line, index): LineItem => {
    const quantity = toScaled(line.quantity, QUANTITY_SCALE)
    const unitPrice = toMinor(line.unitPrice)
    const discount = toMinor(line.discount ?? '0')
    const tax = toMinor(line.tax ?? '0')
    if (quantity <= 0n) throw validationError(`Line ${index + 1}: quantity must be greater than zero.`)
    const gross = roundHalfUp(quantity * unitPrice, 10n ** BigInt(QUANTITY_SCALE))
    if (gross > MAX_AMOUNT_MINOR) throw validationError(`Line ${index + 1}: the line amount is too large.`)
    if (discount > gross) throw validationError(`Line ${index + 1}: discount cannot exceed the line amount.`)
    const lineTotal = gross - discount + tax
    if (lineTotal > MAX_AMOUNT_MINOR) throw validationError(`Line ${index + 1}: the line total is too large.`)
    subtotal += gross
    discountTotal += discount
    taxTotal += tax
    return {
      position: index + 1,
      description: line.description,
      quantity: fromScaled(quantity, QUANTITY_SCALE),
      unitPrice: fromMinor(unitPrice),
      discount: fromMinor(discount),
      tax: fromMinor(tax),
      lineTotal: fromMinor(lineTotal),
    }
  })
  return {
    items,
    totals: {
      subtotal: fromMinor(subtotal),
      discount: fromMinor(discountTotal),
      tax: fromMinor(taxTotal),
      total: fromMinor(subtotal - discountTotal + taxTotal),
    },
  }
}

export function compareMoney(a: string, b: string): number {
  const left = toMinor(a)
  const right = toMinor(b)
  return left === right ? 0 : left < right ? -1 : 1
}

export function subtractMoney(a: string, b: string): string {
  return fromMinor(toMinor(a) - toMinor(b))
}

export function isZero(amount: string): boolean {
  return toMinor(amount) === 0n
}
