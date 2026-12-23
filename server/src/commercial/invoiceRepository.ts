import type { Pool, PoolClient } from '../db/pool.ts'
import { containsPattern, pageSql, SqlWhere, type PageInput, type PageResult } from '../repositories/crmQuery.ts'
import { iso, isoOrNull, setClause } from './rows.ts'
import { addCommercialScope, type CommercialScope } from './scope.ts'
import type { Invoice, InvoiceStatus, Totals } from './types.ts'

type Db = Pool | PoolClient

type InvoiceRow = {
  id: string
  created_at: Date
  updated_at: Date
  organization_id: string
  commercial_account_id: string
  account_name: string
  contract_id: string | null
  contract_number: string | null
  proposal_id: string | null
  proposal_number: string | null
  invoice_number: string
  status: InvoiceStatus
  currency: string
  issue_date: string | null
  due_date: string | null
  subtotal: string
  discount: string
  tax: string
  total: string
  amount_paid: string
  amount_due: string
  issued_at: Date | null
  notes: string | null
}

const INVOICE_SELECT = `
  SELECT i.id, i.created_at, i.updated_at, i.organization_id, i.commercial_account_id, a.name AS account_name,
         i.contract_id, c.contract_number, i.proposal_id, p.proposal_number, i.invoice_number, i.status, i.currency,
         i.issue_date::text AS issue_date, i.due_date::text AS due_date,
         i.subtotal::text AS subtotal, i.discount::text AS discount, i.tax::text AS tax, i.total::text AS total,
         i.amount_paid::text AS amount_paid, i.amount_due::text AS amount_due, i.issued_at, i.notes
  FROM invoices i
  JOIN commercial_accounts a ON a.id = i.commercial_account_id
  LEFT JOIN contracts c ON c.id = i.contract_id
  LEFT JOIN proposals p ON p.id = i.proposal_id`

function mapInvoice(row: InvoiceRow): Invoice {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    organizationId: row.organization_id,
    accountId: row.commercial_account_id,
    accountName: row.account_name,
    contractId: row.contract_id,
    contractNumber: row.contract_number,
    proposalId: row.proposal_id,
    proposalNumber: row.proposal_number,
    invoiceNumber: row.invoice_number,
    status: row.status,
    currency: row.currency,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    subtotal: row.subtotal,
    discount: row.discount,
    tax: row.tax,
    total: row.total,
    amountPaid: row.amount_paid,
    amountDue: row.amount_due,
    issuedAt: isoOrNull(row.issued_at),
    notes: row.notes,
  }
}

export type InvoiceListFilters = {
  q?: string
  status?: InvoiceStatus
  organizationId?: string
  accountId?: string
  contractId?: string
}

export async function listInvoicesPage(
  db: Db,
  scope: CommercialScope,
  filters: InvoiceListFilters,
  page: PageInput,
): Promise<PageResult<Invoice>> {
  const where = new SqlWhere()
  addCommercialScope(where, scope, 'i.organization_id', filters.organizationId)
  if (filters.q) {
    const pattern = where.param(containsPattern(filters.q))
    where.add(`(i.invoice_number ILIKE ${pattern} ESCAPE '\\' OR a.name ILIKE ${pattern} ESCAPE '\\')`)
  }
  if (filters.status) where.add(`i.status = ${where.param(filters.status)}`)
  if (filters.accountId) where.add(`i.commercial_account_id = ${where.param(filters.accountId)}::uuid`)
  if (filters.contractId) where.add(`i.contract_id = ${where.param(filters.contractId)}::uuid`)
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM invoices i JOIN commercial_accounts a ON a.id = i.commercial_account_id ${where.toSql()}`,
    countParams,
  )
  const limit = pageSql(where, page)
  const result = await db.query<InvoiceRow>(
    `${INVOICE_SELECT} ${where.toSql()} ORDER BY i.created_at DESC, i.id DESC ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapInvoice), total: Number(count.rows[0]?.total ?? 0) }
}

export async function getInvoiceInScope(
  db: Db,
  id: string,
  scope: CommercialScope,
  lock: '' | 'FOR UPDATE OF i' = '',
): Promise<Invoice | undefined> {
  const result = await db.query<InvoiceRow>(
    `${INVOICE_SELECT} WHERE i.id = $1 AND i.organization_id = ANY($2::uuid[]) ${lock}`,
    [id, scope.organizationIds],
  )
  return result.rows[0] ? mapInvoice(result.rows[0]) : undefined
}

export async function insertInvoice(
  client: PoolClient,
  input: {
    organizationId: string
    accountId: string
    contractId?: string
    proposalId?: string
    invoiceNumber: string
    currency: string
    issueDate?: string
    dueDate?: string
    notes?: string
    totals: Totals
    createdBy: string
  },
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO invoices (
       organization_id, commercial_account_id, contract_id, proposal_id, invoice_number, currency,
       issue_date, due_date, subtotal, discount, tax, total, amount_paid, amount_due, notes, created_by_staff_user_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, $12, $13, $14)
     RETURNING id`,
    [
      input.organizationId,
      input.accountId,
      input.contractId ?? null,
      input.proposalId ?? null,
      input.invoiceNumber,
      input.currency,
      input.issueDate ?? null,
      input.dueDate ?? null,
      input.totals.subtotal,
      input.totals.discount,
      input.totals.tax,
      input.totals.total,
      input.notes ?? null,
      input.createdBy,
    ],
  )
  return result.rows[0].id
}

const INVOICE_COLUMNS = {
  issueDate: 'issue_date',
  dueDate: 'due_date',
  notes: 'notes',
  status: 'status',
  subtotal: 'subtotal',
  discount: 'discount',
  tax: 'tax',
  total: 'total',
  amountPaid: 'amount_paid',
  amountDue: 'amount_due',
}

export async function updateInvoice(
  client: PoolClient,
  id: string,
  fields: Record<string, unknown>,
  options: { issue?: boolean } = {},
) {
  const params: unknown[] = []
  const sets = setClause(fields, INVOICE_COLUMNS, params)
  if (options.issue) sets.push('issued_at = now()')
  if (sets.length === 0) return
  params.push(id)
  await client.query(`UPDATE invoices SET ${sets.join(', ')} WHERE id = $${params.length}`, params)
}

/** Locks the invoice row for balance changes. Callers take this lock before any payment row. */
export async function lockInvoiceForBalance(
  client: PoolClient,
  id: string,
  scope: CommercialScope,
): Promise<Invoice | undefined> {
  return getInvoiceInScope(client, id, scope, 'FOR UPDATE OF i')
}

export async function sumSucceededPayments(client: PoolClient, invoiceId: string): Promise<string> {
  const result = await client.query<{ paid: string }>(
    `SELECT coalesce(sum(amount), 0)::numeric(18, 2)::text AS paid
     FROM payments WHERE invoice_id = $1 AND status = 'SUCCEEDED'`,
    [invoiceId],
  )
  return result.rows[0]?.paid ?? '0.00'
}

export async function countPendingPayments(client: PoolClient, invoiceId: string): Promise<number> {
  const result = await client.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM payments WHERE invoice_id = $1 AND status = 'PENDING'`,
    [invoiceId],
  )
  return Number(result.rows[0]?.total ?? 0)
}

export async function currentDate(db: Db): Promise<string> {
  const result = await db.query<{ today: string }>('SELECT current_date::text AS today')
  return result.rows[0].today
}
