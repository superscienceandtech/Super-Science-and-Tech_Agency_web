import type { LineItem, LineItemInput } from './types.ts'

/** Mirrors the API format rules for early feedback. The server validates and prices every line again. */
const AMOUNT = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/
const QUANTITY = /^(0|[1-9]\d{0,7})(\.\d{1,4})?$/
export const MAX_LINE_ITEMS = 100

export type LineItemDraft = { key: number; description: string; quantity: string; unitPrice: string; discount: string; tax: string }

let nextKey = 1

export function emptyLine(): LineItemDraft {
  return { key: nextKey++, description: '', quantity: '1', unitPrice: '', discount: '', tax: '' }
}

export function draftsFromItems(items: readonly LineItem[]): LineItemDraft[] {
  return items.map((item) => ({
    key: nextKey++,
    description: item.description,
    quantity: item.quantity.includes('.') ? item.quantity.replace(/\.?0+$/, '') : item.quantity,
    unitPrice: item.unitPrice,
    discount: item.discount === '0.00' ? '' : item.discount,
    tax: item.tax === '0.00' ? '' : item.tax,
  }))
}

export type LineItemsResult = { ok: true; items: LineItemInput[] } | { ok: false; error: string }

/** Builds the request body. No totals are sent: the server computes every line and document total. */
export function lineItemsPayload(drafts: readonly LineItemDraft[]): LineItemsResult {
  if (drafts.length > MAX_LINE_ITEMS) return { ok: false, error: `Use at most ${MAX_LINE_ITEMS} line items.` }
  const items: LineItemInput[] = []
  for (const [index, draft] of drafts.entries()) {
    const line = `Line ${index + 1}`
    const description = draft.description.trim()
    const quantity = draft.quantity.trim()
    const unitPrice = draft.unitPrice.trim()
    const discount = draft.discount.trim()
    const tax = draft.tax.trim()
    if (!description) return { ok: false, error: `${line}: enter a description.` }
    if (!QUANTITY.test(quantity) || !/[1-9]/.test(quantity)) {
      return { ok: false, error: `${line}: quantity must be greater than zero with at most 4 decimals.` }
    }
    if (!AMOUNT.test(unitPrice)) return { ok: false, error: `${line}: unit price must be a non-negative amount with at most 2 decimals.` }
    if (discount && !AMOUNT.test(discount)) return { ok: false, error: `${line}: discount must be a non-negative amount.` }
    if (tax && !AMOUNT.test(tax)) return { ok: false, error: `${line}: tax must be a non-negative amount.` }
    items.push({
      description,
      quantity,
      unitPrice,
      ...(discount ? { discount } : {}),
      ...(tax ? { tax } : {}),
    })
  }
  return { ok: true, items }
}

export function isAmount(value: string): boolean {
  return AMOUNT.test(value.trim())
}

export function isPositiveAmount(value: string): boolean {
  return isAmount(value) && /[1-9]/.test(value)
}
