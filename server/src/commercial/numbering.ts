import type { PoolClient } from '../db/pool.ts'

/** SUPPORT_TICKET shares this sequence table so every human-facing number uses one locking scheme. */
export type NumberKind = 'PROPOSAL' | 'CONTRACT' | 'INVOICE' | 'PAYMENT' | 'SUPPORT_TICKET'

/**
 * Must run inside the transaction that inserts the document. The UPDATE row lock serializes
 * concurrent creators and a rollback releases the value, so numbers are unique and gapless.
 */
export async function nextDocumentNumber(client: PoolClient, kind: NumberKind): Promise<string> {
  const result = await client.query<{ prefix: string; value: string }>(
    `UPDATE commercial_number_sequences
     SET next_value = next_value + 1
     WHERE kind = $1
     RETURNING prefix, (next_value - 1)::text AS value`,
    [kind],
  )
  const row = result.rows[0]
  if (!row) throw new Error(`Missing number sequence for ${kind}`)
  return `${row.prefix}-${row.value.padStart(6, '0')}`
}

export const DOCUMENT_NUMBER_PATTERNS = {
  PROPOSAL: /^PROP-\d{6,}$/,
  CONTRACT: /^CON-\d{6,}$/,
  INVOICE: /^INV-\d{6,}$/,
  PAYMENT: /^PAY-\d{6,}$/,
  SUPPORT_TICKET: /^SUP-\d{6,}$/,
} as const satisfies Record<NumberKind, RegExp>
