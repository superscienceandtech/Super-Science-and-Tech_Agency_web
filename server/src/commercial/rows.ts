import type { LineItem } from './types.ts'

export function iso(value: Date): string {
  return value.toISOString()
}

export function isoOrNull(value: Date | null): string | null {
  return value ? value.toISOString() : null
}

export type ItemRow = {
  position: number
  description: string
  quantity: string
  unit_price: string
  discount: string
  tax: string
  line_total: string
}

export function mapItem(row: ItemRow): LineItem {
  return {
    position: row.position,
    description: row.description,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    discount: row.discount,
    tax: row.tax,
    lineTotal: row.line_total,
  }
}

/** Builds `SET a = $n, b = $m` from an allow-listed column map. Values are always bound. */
export function setClause(
  fields: Record<string, unknown>,
  columns: Record<string, string>,
  params: unknown[],
): string[] {
  const sets: string[] = []
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue
    const column = columns[key]
    if (!column) throw new Error(`Column not allowed: ${key}`)
    params.push(value)
    sets.push(`${column} = $${params.length}`)
  }
  return sets
}
