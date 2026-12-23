import type { Pool, PoolClient } from '../db/pool.ts'
import { containsPattern, pageSql, SqlWhere, type PageInput, type PageResult } from '../repositories/crmQuery.ts'
import { iso, isoOrNull } from './rows.ts'
import { addCommercialScope, type CommercialScope } from './scope.ts'
import type { Payment, PaymentMethod, PaymentStatus } from './types.ts'

type Db = Pool | PoolClient

type PaymentRow = {
  id: string
  created_at: Date
  updated_at: Date
  organization_id: string
  commercial_account_id: string
  account_name: string
  invoice_id: string
  invoice_number: string
  payment_number: string
  amount: string
  currency: string
  status: PaymentStatus
  method: PaymentMethod
  provider: string | null
  provider_reference: string | null
  paid_at: Date | null
  refunded_at: Date | null
}

const PAYMENT_SELECT = `
  SELECT pm.id, pm.created_at, pm.updated_at, pm.organization_id, pm.commercial_account_id, a.name AS account_name,
         pm.invoice_id, i.invoice_number, pm.payment_number, pm.amount::text AS amount, pm.currency, pm.status,
         pm.method, pm.provider, pm.provider_reference, pm.paid_at, pm.refunded_at
  FROM payments pm
  JOIN commercial_accounts a ON a.id = pm.commercial_account_id
  JOIN invoices i ON i.id = pm.invoice_id`

function mapPayment(row: PaymentRow): Payment {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    organizationId: row.organization_id,
    accountId: row.commercial_account_id,
    accountName: row.account_name,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number,
    paymentNumber: row.payment_number,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    method: row.method,
    provider: row.provider,
    providerReference: row.provider_reference,
    paidAt: isoOrNull(row.paid_at),
    refundedAt: isoOrNull(row.refunded_at),
  }
}

export type PaymentListFilters = {
  q?: string
  status?: PaymentStatus
  organizationId?: string
  accountId?: string
  invoiceId?: string
}

export async function listPaymentsPage(
  db: Db,
  scope: CommercialScope,
  filters: PaymentListFilters,
  page: PageInput,
): Promise<PageResult<Payment>> {
  const where = new SqlWhere()
  addCommercialScope(where, scope, 'pm.organization_id', filters.organizationId)
  if (filters.q) {
    const pattern = where.param(containsPattern(filters.q))
    where.add(`(pm.payment_number ILIKE ${pattern} ESCAPE '\\' OR i.invoice_number ILIKE ${pattern} ESCAPE '\\' OR a.name ILIKE ${pattern} ESCAPE '\\')`)
  }
  if (filters.status) where.add(`pm.status = ${where.param(filters.status)}`)
  if (filters.accountId) where.add(`pm.commercial_account_id = ${where.param(filters.accountId)}::uuid`)
  if (filters.invoiceId) where.add(`pm.invoice_id = ${where.param(filters.invoiceId)}::uuid`)
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total
     FROM payments pm
     JOIN commercial_accounts a ON a.id = pm.commercial_account_id
     JOIN invoices i ON i.id = pm.invoice_id
     ${where.toSql()}`,
    countParams,
  )
  const limit = pageSql(where, page)
  const result = await db.query<PaymentRow>(
    `${PAYMENT_SELECT} ${where.toSql()} ORDER BY pm.created_at DESC, pm.id DESC ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapPayment), total: Number(count.rows[0]?.total ?? 0) }
}

export async function getPaymentInScope(
  db: Db,
  id: string,
  scope: CommercialScope,
  lock: '' | 'FOR UPDATE OF pm' = '',
): Promise<Payment | undefined> {
  const result = await db.query<PaymentRow>(
    `${PAYMENT_SELECT} WHERE pm.id = $1 AND pm.organization_id = ANY($2::uuid[]) ${lock}`,
    [id, scope.organizationIds],
  )
  return result.rows[0] ? mapPayment(result.rows[0]) : undefined
}

export async function insertPayment(
  client: PoolClient,
  input: {
    organizationId: string
    accountId: string
    invoiceId: string
    paymentNumber: string
    amount: string
    currency: string
    status: PaymentStatus
    method: PaymentMethod
    provider?: string
    providerReference?: string
    paidAt: string | null
    createdBy: string
  },
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO payments (
       organization_id, commercial_account_id, invoice_id, payment_number, amount, currency,
       status, method, provider, provider_reference, paid_at, created_by_staff_user_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING id`,
    [
      input.organizationId,
      input.accountId,
      input.invoiceId,
      input.paymentNumber,
      input.amount,
      input.currency,
      input.status,
      input.method,
      input.provider ?? null,
      input.providerReference ?? null,
      input.paidAt,
      input.createdBy,
    ],
  )
  return result.rows[0].id
}

export async function setPaymentStatus(
  client: PoolClient,
  id: string,
  status: PaymentStatus,
  paidAt: string | null,
) {
  await client.query(
    `UPDATE payments
     SET status = $2,
         paid_at = CASE WHEN $2 = 'SUCCEEDED' THEN $3::timestamptz ELSE paid_at END,
         refunded_at = CASE WHEN $2 = 'REFUNDED' THEN now() ELSE refunded_at END
     WHERE id = $1`,
    [id, status, paidAt],
  )
}
