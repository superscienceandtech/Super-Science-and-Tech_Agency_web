/**
 * Display helpers for commercial values. Amounts arrive from the API as decimal strings
 * (e.g. "1250.00") and are formatted as text so no binary floating point touches them.
 */
const AMOUNT = /^-?\d+(\.\d{1,2})?$/
const QUANTITY = /^\d+(\.\d{1,4})?$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

export function formatMoney(amount: string | null | undefined, currency: string): string {
  if (amount === null || amount === undefined || !AMOUNT.test(amount)) return 'Not available'
  const negative = amount.startsWith('-')
  const [whole, fraction = ''] = amount.replace('-', '').split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${negative ? '-' : ''}${currency} ${grouped}.${fraction.padEnd(2, '0')}`
}

export function formatQuantity(quantity: string): string {
  if (!QUANTITY.test(quantity)) return quantity
  return quantity.includes('.') ? quantity.replace(/\.?0+$/, '') : quantity
}

/** Calendar dates (YYYY-MM-DD) are shown as stored, without a timezone shift. */
export function formatDay(value: string | null | undefined): string {
  if (!value || !DAY.test(value)) return 'Not set'
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return 'Not set'
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
}

export function commercialStatusLabel(status: string): string {
  const words = status.toLowerCase().split('_')
  return words.map((word, index) => (index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word)).join(' ')
}

export function paymentMethodLabel(method: string): string {
  if (method === 'BANK_TRANSFER') return 'Bank transfer'
  return commercialStatusLabel(method)
}

export type CurrencyTotal = { currency: string; amount: string; count: number }

/** One line per currency. Different currencies are never added together. */
export function currencyTotalsLabel(totals: readonly CurrencyTotal[], noun: readonly [singular: string, plural: string]): string[] {
  return totals.map(
    (total) => `${formatMoney(total.amount, total.currency)} across ${total.count} ${total.count === 1 ? noun[0] : noun[1]}`,
  )
}
