import type { ClientPermission } from '../client/permissions.ts'
import type { Pool } from '../db/pool.ts'
import { notFoundError, validationError } from '../validation/errors.ts'
import type {
  ClientAccountView,
  ClientContractView,
  ClientInvoiceView,
  ClientLineItem,
  ClientPaymentView,
  ClientProposalView,
} from './clientDtos.ts'
import { mapItem, type ItemRow } from './rows.ts'
import { DOCUMENT_NUMBER_PATTERNS, type NumberKind } from './numbering.ts'
import { CONTRACT_STATUSES, INVOICE_STATUSES, PROPOSAL_STATUSES } from './types.ts'

/**
 * Read-only client projections. Every query is bound to the session's active organization,
 * and only documents that were shared with the client are returned:
 * proposals once sent, contracts once sent for signature, invoices once issued.
 */

type Page = { page: number; limit: number }

const iso = (value: Date | null) => (value ? value.toISOString() : null)

export function parseDocumentNumber(kind: NumberKind, value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value
  if (!raw || !DOCUMENT_NUMBER_PATTERNS[kind].test(raw)) throw validationError('The document number is invalid.')
  return raw
}

export const PROPOSAL_VISIBLE = 'p.organization_id = $1 AND p.sent_at IS NOT NULL'
export const CONTRACT_VISIBLE = 'c.organization_id = $1 AND c.shared_at IS NOT NULL'
export const INVOICE_VISIBLE = 'i.organization_id = $1 AND i.issued_at IS NOT NULL'

type ProposalRow = {
  proposal_number: string
  title: string
  status: ClientProposalView['status']
  account_name: string
  currency: string
  subtotal: string
  discount: string
  tax: string
  total: string
  valid_until: string | null
  sent_at: Date | null
  accepted_at: Date | null
  rejected_at: Date | null
}

const PROPOSAL_SELECT = `
  SELECT p.proposal_number, p.title, p.status, a.name AS account_name, p.currency,
         p.subtotal::text AS subtotal, p.discount::text AS discount, p.tax::text AS tax, p.total::text AS total,
         p.valid_until::text AS valid_until, p.sent_at, p.accepted_at, p.rejected_at
  FROM proposals p
  JOIN commercial_accounts a ON a.id = p.commercial_account_id`

function toProposal(row: ProposalRow): ClientProposalView {
  return {
    number: row.proposal_number,
    title: row.title,
    status: row.status,
    accountName: row.account_name,
    currency: row.currency,
    subtotal: row.subtotal,
    discount: row.discount,
    tax: row.tax,
    total: row.total,
    validUntil: row.valid_until,
    sentAt: iso(row.sent_at),
    acceptedAt: iso(row.accepted_at),
    rejectedAt: iso(row.rejected_at),
  }
}

type ContractRow = {
  contract_number: string
  title: string
  status: ClientContractView['status']
  account_name: string
  proposal_number: string | null
  effective_date: string | null
  start_date: string | null
  end_date: string | null
  signed_at: Date | null
  shared_at: Date | null
}

const CONTRACT_SELECT = `
  SELECT c.contract_number, c.title, c.status, a.name AS account_name,
         CASE WHEN p.sent_at IS NOT NULL THEN p.proposal_number END AS proposal_number,
         c.effective_date::text AS effective_date, c.start_date::text AS start_date, c.end_date::text AS end_date,
         c.signed_at, c.shared_at
  FROM contracts c
  JOIN commercial_accounts a ON a.id = c.commercial_account_id
  LEFT JOIN proposals p ON p.id = c.proposal_id`

function toContract(row: ContractRow): ClientContractView {
  return {
    number: row.contract_number,
    title: row.title,
    status: row.status,
    accountName: row.account_name,
    proposalNumber: row.proposal_number,
    effectiveDate: row.effective_date,
    startDate: row.start_date,
    endDate: row.end_date,
    signedAt: iso(row.signed_at),
    sharedAt: iso(row.shared_at),
  }
}

type InvoiceRow = {
  invoice_number: string
  status: ClientInvoiceView['status']
  account_name: string
  contract_number: string | null
  proposal_number: string | null
  currency: string
  issue_date: string | null
  due_date: string | null
  subtotal: string
  discount: string
  tax: string
  total: string
  amount_paid: string
  amount_due: string
}

const INVOICE_SELECT = `
  SELECT i.invoice_number, i.status, a.name AS account_name,
         CASE WHEN c.shared_at IS NOT NULL THEN c.contract_number END AS contract_number,
         CASE WHEN p.sent_at IS NOT NULL THEN p.proposal_number END AS proposal_number,
         i.currency, i.issue_date::text AS issue_date, i.due_date::text AS due_date,
         i.subtotal::text AS subtotal, i.discount::text AS discount, i.tax::text AS tax, i.total::text AS total,
         i.amount_paid::text AS amount_paid, i.amount_due::text AS amount_due
  FROM invoices i
  JOIN commercial_accounts a ON a.id = i.commercial_account_id
  LEFT JOIN contracts c ON c.id = i.contract_id
  LEFT JOIN proposals p ON p.id = i.proposal_id`

function toInvoice(row: InvoiceRow): ClientInvoiceView {
  return {
    number: row.invoice_number,
    status: row.status,
    accountName: row.account_name,
    contractNumber: row.contract_number,
    proposalNumber: row.proposal_number,
    currency: row.currency,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    subtotal: row.subtotal,
    discount: row.discount,
    tax: row.tax,
    total: row.total,
    amountPaid: row.amount_paid,
    amountDue: row.amount_due,
  }
}

type PaymentRow = {
  payment_number: string
  invoice_number: string
  amount: string
  currency: string
  status: ClientPaymentView['status']
  method: ClientPaymentView['method']
  paid_at: Date | null
  refunded_at: Date | null
  created_at: Date
}

const PAYMENT_SELECT = `
  SELECT pm.payment_number, i.invoice_number, pm.amount::text AS amount, pm.currency, pm.status, pm.method,
         pm.paid_at, pm.refunded_at, pm.created_at
  FROM payments pm
  JOIN invoices i ON i.id = pm.invoice_id`

function toPayment(row: PaymentRow): ClientPaymentView {
  return {
    number: row.payment_number,
    invoiceNumber: row.invoice_number,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    method: row.method,
    paidAt: iso(row.paid_at),
    refundedAt: iso(row.refunded_at),
    createdAt: row.created_at.toISOString(),
  }
}

const ITEM_COLUMNS =
  'position, description, quantity::text AS quantity, unit_price::text AS unit_price, discount::text AS discount, tax::text AS tax, line_total::text AS line_total'

async function paged<Row, View>(
  pool: Pool,
  sql: { select: string; from: string; where: string; order: string },
  organizationId: string,
  page: Page,
  map: (row: Row) => View,
) {
  const count = await pool.query<{ total: string }>(`SELECT count(*)::text AS total ${sql.from} WHERE ${sql.where}`, [
    organizationId,
  ])
  const rows = await pool.query(`${sql.select} WHERE ${sql.where} ORDER BY ${sql.order} LIMIT $2 OFFSET $3`, [
    organizationId,
    page.limit,
    (page.page - 1) * page.limit,
  ])
  return {
    data: rows.rows.map((row) => map(row as Row)),
    meta: { page: page.page, limit: page.limit, total: Number(count.rows[0]?.total ?? 0) },
  }
}

export function listClientProposals(pool: Pool, organizationId: string, page: Page) {
  return paged(
    pool,
    { select: PROPOSAL_SELECT, from: 'FROM proposals p', where: PROPOSAL_VISIBLE, order: 'p.sent_at DESC, p.id DESC' },
    organizationId,
    page,
    toProposal,
  )
}

export async function getClientProposal(pool: Pool, organizationId: string, number: string) {
  const result = await pool.query<ProposalRow & { id: string }>(
    `${PROPOSAL_SELECT.replace('SELECT ', 'SELECT p.id, ')} WHERE ${PROPOSAL_VISIBLE} AND p.proposal_number = $2`,
    [organizationId, number],
  )
  const row = result.rows[0]
  if (!row) throw notFoundError('Proposal not found.')
  const items = await pool.query<ItemRow>(
    `SELECT ${ITEM_COLUMNS} FROM proposal_items WHERE proposal_id = $1 ORDER BY position`,
    [row.id],
  )
  return { ...toProposal(row), items: items.rows.map(mapItem) satisfies ClientLineItem[] }
}

export function listClientContracts(pool: Pool, organizationId: string, page: Page) {
  return paged(
    pool,
    { select: CONTRACT_SELECT, from: 'FROM contracts c', where: CONTRACT_VISIBLE, order: 'c.shared_at DESC, c.id DESC' },
    organizationId,
    page,
    toContract,
  )
}

export async function getClientContract(pool: Pool, organizationId: string, number: string) {
  const result = await pool.query<ContractRow>(`${CONTRACT_SELECT} WHERE ${CONTRACT_VISIBLE} AND c.contract_number = $2`, [
    organizationId,
    number,
  ])
  const row = result.rows[0]
  if (!row) throw notFoundError('Contract not found.')
  return toContract(row)
}

export function listClientInvoices(pool: Pool, organizationId: string, page: Page) {
  return paged(
    pool,
    { select: INVOICE_SELECT, from: 'FROM invoices i', where: INVOICE_VISIBLE, order: 'i.issued_at DESC, i.id DESC' },
    organizationId,
    page,
    toInvoice,
  )
}

export async function getClientInvoice(pool: Pool, organizationId: string, number: string) {
  const result = await pool.query<InvoiceRow & { id: string }>(
    `${INVOICE_SELECT.replace('SELECT ', 'SELECT i.id, ')} WHERE ${INVOICE_VISIBLE} AND i.invoice_number = $2`,
    [organizationId, number],
  )
  const row = result.rows[0]
  if (!row) throw notFoundError('Invoice not found.')
  const items = await pool.query<ItemRow>(`SELECT ${ITEM_COLUMNS} FROM invoice_items WHERE invoice_id = $1 ORDER BY position`, [
    row.id,
  ])
  return { ...toInvoice(row), items: items.rows.map(mapItem) satisfies ClientLineItem[] }
}

export const PAYMENT_VISIBLE = `pm.organization_id = $1 AND i.issued_at IS NOT NULL`

export function listClientPayments(pool: Pool, organizationId: string, page: Page) {
  return paged(
    pool,
    {
      select: PAYMENT_SELECT,
      from: 'FROM payments pm JOIN invoices i ON i.id = pm.invoice_id',
      where: PAYMENT_VISIBLE,
      order: 'pm.created_at DESC, pm.id DESC',
    },
    organizationId,
    page,
    toPayment,
  )
}

export async function getClientPayment(pool: Pool, organizationId: string, number: string) {
  const result = await pool.query<PaymentRow>(`${PAYMENT_SELECT} WHERE ${PAYMENT_VISIBLE} AND pm.payment_number = $2`, [
    organizationId,
    number,
  ])
  const row = result.rows[0]
  if (!row) throw notFoundError('Payment not found.')
  return toPayment(row)
}

type CurrencyTotal = { currency: string; amount: string; count: number }

async function statusCounts<S extends string>(pool: Pool, sql: string, statuses: readonly S[], organizationId: string) {
  const result = await pool.query<{ status: S; total: string }>(sql, [organizationId])
  const counts = Object.fromEntries(statuses.map((status) => [status, 0])) as Record<S, number>
  for (const row of result.rows) counts[row.status] = Number(row.total)
  return counts
}

async function currencyTotals(pool: Pool, sql: string, organizationId: string): Promise<CurrencyTotal[]> {
  const result = await pool.query<{ currency: string; amount: string; total: string }>(sql, [organizationId])
  return result.rows.map((row) => ({ currency: row.currency, amount: row.amount, count: Number(row.total) }))
}

/** Only sections the caller may read are computed. Values come from stored records only. */
export async function getClientCommercialSummary(
  pool: Pool,
  organizationId: string,
  permissions: readonly ClientPermission[],
) {
  const can = (permission: ClientPermission) => permissions.includes(permission)
  const accountsQuery = pool.query<{
    name: string
    currency: string
    billing_email: string | null
    billing_address: string | null
  }>(
    `SELECT name, currency, billing_email, billing_address
     FROM commercial_accounts WHERE organization_id = $1 AND status = 'ACTIVE' ORDER BY lower(name) LIMIT 20`,
    [organizationId],
  )
  const [accounts, proposals, contracts, invoices, payments] = await Promise.all([
    accountsQuery,
    can('portal.proposals.read')
      ? statusCounts(
          pool,
          `SELECT p.status, count(*)::text AS total FROM proposals p WHERE ${PROPOSAL_VISIBLE} GROUP BY p.status`,
          PROPOSAL_STATUSES.filter((status) => status !== 'DRAFT'),
          organizationId,
        )
      : null,
    can('portal.contracts.read')
      ? statusCounts(
          pool,
          `SELECT c.status, count(*)::text AS total FROM contracts c WHERE ${CONTRACT_VISIBLE} GROUP BY c.status`,
          CONTRACT_STATUSES.filter((status) => status !== 'DRAFT'),
          organizationId,
        )
      : null,
    can('portal.invoices.read')
      ? Promise.all([
          statusCounts(
            pool,
            `SELECT i.status, count(*)::text AS total FROM invoices i WHERE ${INVOICE_VISIBLE} GROUP BY i.status`,
            INVOICE_STATUSES.filter((status) => status !== 'DRAFT'),
            organizationId,
          ),
          currencyTotals(
            pool,
            `SELECT i.currency, sum(i.amount_due)::numeric(18, 2)::text AS amount, count(*)::text AS total
             FROM invoices i WHERE ${INVOICE_VISIBLE} AND i.status IN ('ISSUED', 'PARTIALLY_PAID', 'OVERDUE')
             GROUP BY i.currency ORDER BY i.currency`,
            organizationId,
          ),
        ]).then(([byStatus, outstanding]) => ({ byStatus, outstanding }))
      : null,
    can('portal.payments.read')
      ? currencyTotals(
          pool,
          `SELECT pm.currency, sum(pm.amount)::numeric(18, 2)::text AS amount, count(*)::text AS total
           FROM payments pm JOIN invoices i ON i.id = pm.invoice_id
           WHERE ${PAYMENT_VISIBLE} AND pm.status = 'SUCCEEDED'
           GROUP BY pm.currency ORDER BY pm.currency`,
          organizationId,
        ).then((received) => ({ received }))
      : null,
  ])
  return {
    accounts: accounts.rows.map(
      (row): ClientAccountView => ({
        name: row.name,
        currency: row.currency,
        billingEmail: row.billing_email,
        billingAddress: row.billing_address,
      }),
    ),
    proposals: proposals ? { byStatus: proposals } : null,
    contracts: contracts ? { byStatus: contracts } : null,
    invoices,
    payments,
  }
}
