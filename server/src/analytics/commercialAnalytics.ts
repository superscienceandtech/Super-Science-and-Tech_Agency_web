import type { StaffGrants } from '../auth/authorizationRepository.ts'
import { getCommercialSummary } from '../commercial/summaryService.ts'
import { PAYABLE_INVOICE_STATUSES } from '../commercial/transitions.ts'
import {
  PAYMENT_STATUSES,
  type ContractStatus,
  type InvoiceStatus,
  type PaymentStatus,
  type ProposalStatus,
} from '../commercial/types.ts'
import type { Pool } from '../db/pool.ts'
import { SqlWhere } from '../repositories/crmQuery.ts'
import type { ResolvedRange } from './dateRange.ts'
import { addOrganizationScope, organizationPredicate, type AnalyticsScope } from './scope.ts'
import {
  buildSeries,
  countSeries,
  inPeriod,
  isKey,
  periodParams,
  rate,
  sumByCurrency,
  zeroCounts,
  type CurrencyAmount,
  type Rate,
  type Series,
} from './sql.ts'

/** Invoices that no longer represent an amount owed. Excluded from invoiced amounts. */
const WITHDRAWN_INVOICE_STATUSES: readonly InvoiceStatus[] = ['VOID', 'CANCELLED']

export type CommercialSections = {
  proposals: {
    current: { byStatus: Record<ProposalStatus, number> }
    period: { sent: number; accepted: number; rejected: number; acceptance: Rate; acceptedValue: CurrencyAmount[] }
  } | null
  contracts: { current: { byStatus: Record<ContractStatus, number>; active: number }; period: { signed: number } } | null
  invoices: {
    current: { byStatus: Record<InvoiceStatus, number>; outstanding: CurrencyAmount[]; overdue: CurrencyAmount[] }
    period: { issued: number; invoiced: CurrencyAmount[] }
  } | null
  payments: {
    current: { byStatus: Record<PaymentStatus, number> }
    period: { recorded: number; byStatus: Record<PaymentStatus, number>; received: CurrencyAmount[]; refunded: CurrencyAmount[] }
  } | null
}

export type CommercialOrganizationRow = {
  organization: string
  slug: string
  currency: string
  invoicesIssued: number
  invoiced: string
  received: string
  refunded: string
  outstanding: string
  overdue: string
}

export type CommercialAnalytics = CommercialSections & {
  series: { invoicesIssued: Series<'invoicesIssued'> | null; paymentsReceived: Series<'paymentsReceived'> | null }
  byOrganization: CommercialOrganizationRow[] | null
}

const can = (grants: StaffGrants, permission: StaffGrants['permissions'][number]) => grants.permissions.includes(permission)

export function canReadCommercialAnalyticsReport(grants: StaffGrants) {
  return can(grants, 'commercial.invoices.read') && can(grants, 'commercial.payments.read')
}

function scoped(scope: AnalyticsScope, alias: string) {
  const where = new SqlWhere()
  addOrganizationScope(where, scope, `${alias}.organization_id`)
  return where
}

async function proposalPeriod(pool: Pool, scope: AnalyticsScope, range: ResolvedRange) {
  const where = scoped(scope, 'p')
  const period = periodParams(where, range)
  const valueWhere = scoped(scope, 'p')
  valueWhere.add(`p.status = 'ACCEPTED'`)
  valueWhere.add(inPeriod('p.accepted_at', periodParams(valueWhere, range)))
  const [counts, acceptedValue] = await Promise.all([
    pool.query<{ sent: number; accepted: number; rejected: number }>(
      `SELECT count(*) FILTER (WHERE ${inPeriod('p.sent_at', period)})::int AS sent,
              count(*) FILTER (WHERE ${inPeriod('p.accepted_at', period)})::int AS accepted,
              count(*) FILTER (WHERE ${inPeriod('p.rejected_at', period)})::int AS rejected
       FROM proposals p ${where.toSql()}`,
      where.params,
    ),
    sumByCurrency(pool, { table: 'proposals', alias: 'p', column: 'total', where: valueWhere }),
  ])
  const row = counts.rows[0] ?? { sent: 0, accepted: 0, rejected: 0 }
  return { ...row, acceptance: rate(row.accepted, row.accepted + row.rejected), acceptedValue }
}

async function contractsSigned(pool: Pool, scope: AnalyticsScope, range: ResolvedRange) {
  const where = scoped(scope, 'c')
  where.add(inPeriod('c.signed_at', periodParams(where, range)))
  const result = await pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM contracts c ${where.toSql()}`, where.params)
  return result.rows[0]?.total ?? 0
}

async function invoicePeriod(pool: Pool, scope: AnalyticsScope, range: ResolvedRange) {
  const where = scoped(scope, 'i')
  where.add(inPeriod('i.issued_at', periodParams(where, range)))
  const amountWhere = scoped(scope, 'i')
  amountWhere.add(inPeriod('i.issued_at', periodParams(amountWhere, range)))
  amountWhere.add(`NOT (i.status = ANY(${amountWhere.param(WITHDRAWN_INVOICE_STATUSES)}::text[]))`)
  const [issued, invoiced] = await Promise.all([
    pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM invoices i ${where.toSql()}`, where.params),
    sumByCurrency(pool, { table: 'invoices', alias: 'i', column: 'total', where: amountWhere }),
  ])
  return { issued: issued.rows[0]?.total ?? 0, invoiced }
}

async function paymentPeriod(pool: Pool, scope: AnalyticsScope, range: ResolvedRange) {
  const statusWhere = scoped(scope, 'pm')
  statusWhere.add(inPeriod('pm.created_at', periodParams(statusWhere, range)))
  const receivedWhere = scoped(scope, 'pm')
  receivedWhere.add(`pm.status = 'SUCCEEDED'`)
  receivedWhere.add(inPeriod('pm.paid_at', periodParams(receivedWhere, range)))
  const refundedWhere = scoped(scope, 'pm')
  refundedWhere.add(`pm.status = 'REFUNDED'`)
  refundedWhere.add(inPeriod('pm.refunded_at', periodParams(refundedWhere, range)))
  const [statuses, received, refunded] = await Promise.all([
    pool.query<{ status: string; total: number }>(
      `SELECT pm.status, count(*)::int AS total FROM payments pm ${statusWhere.toSql()} GROUP BY pm.status`,
      statusWhere.params,
    ),
    sumByCurrency(pool, { table: 'payments', alias: 'pm', column: 'amount', where: receivedWhere }),
    sumByCurrency(pool, { table: 'payments', alias: 'pm', column: 'amount', where: refundedWhere }),
  ])
  const byStatus = zeroCounts(PAYMENT_STATUSES)
  let recorded = 0
  for (const row of statuses.rows) {
    recorded += row.total
    if (isKey(PAYMENT_STATUSES, row.status)) byStatus[row.status] += row.total
  }
  return { recorded, byStatus, received, refunded }
}

/**
 * Current figures come from the P12 commercial summary itself (same statuses, same NUMERIC sums);
 * period figures add date filters on the lifecycle timestamps P12 records.
 */
export async function commercialSections(
  pool: Pool,
  scope: AnalyticsScope,
  range: ResolvedRange,
  grants: StaffGrants,
): Promise<CommercialSections> {
  const [summary, proposals, signed, invoices, payments] = await Promise.all([
    getCommercialSummary(pool, { organizationIds: scope.organizationIds }, scope.filter, grants),
    can(grants, 'commercial.proposals.read') ? proposalPeriod(pool, scope, range) : null,
    can(grants, 'commercial.contracts.read') ? contractsSigned(pool, scope, range) : null,
    can(grants, 'commercial.invoices.read') ? invoicePeriod(pool, scope, range) : null,
    can(grants, 'commercial.payments.read') ? paymentPeriod(pool, scope, range) : null,
  ])
  return {
    proposals:
      summary.proposals && proposals ? { current: { byStatus: summary.proposals.byStatus }, period: proposals } : null,
    contracts:
      summary.contracts && signed !== null
        ? { current: { byStatus: summary.contracts.byStatus, active: summary.contracts.byStatus.ACTIVE }, period: { signed } }
        : null,
    invoices:
      summary.invoices && invoices
        ? {
            current: {
              byStatus: summary.invoices.byStatus,
              outstanding: summary.invoices.outstanding,
              overdue: summary.invoices.overdue,
            },
            period: invoices,
          }
        : null,
    payments: summary.payments && payments ? { current: { byStatus: summary.payments.byStatus }, period: payments } : null,
  }
}

/** One row per organization and currency with at least one invoice or payment. Never converts currencies. */
export async function commercialByOrganization(
  pool: Pool,
  scope: AnalyticsScope,
  range: ResolvedRange,
  limit: number,
): Promise<CommercialOrganizationRow[]> {
  const where = new SqlWhere()
  const period = periodParams(where, range)
  const invoiceScope = organizationPredicate(where, scope, 'i.organization_id')
  const paymentScope = organizationPredicate(where, scope, 'pm.organization_id')
  const payable = where.param(PAYABLE_INVOICE_STATUSES)
  const withdrawn = where.param(WITHDRAWN_INVOICE_STATUSES)
  const cap = where.param(limit)
  const money = (expression: string) => `coalesce(${expression}, 0)::numeric(18, 2)::text`
  const result = await pool.query<{
    name: string
    slug: string
    currency: string
    issued: number
    invoiced: string
    received: string
    refunded: string
    outstanding: string
    overdue: string
  }>(
    `WITH inv AS (
       SELECT i.organization_id, i.currency,
              count(*) FILTER (WHERE ${inPeriod('i.issued_at', period)})::int AS issued,
              sum(i.total) FILTER (WHERE ${inPeriod('i.issued_at', period)} AND NOT (i.status = ANY(${withdrawn}::text[]))) AS invoiced,
              sum(i.amount_due) FILTER (WHERE i.status = ANY(${payable}::text[])) AS outstanding,
              sum(i.amount_due) FILTER (WHERE i.status = 'OVERDUE') AS overdue
       FROM invoices i WHERE ${invoiceScope}
       GROUP BY i.organization_id, i.currency
     ), pay AS (
       SELECT pm.organization_id, pm.currency,
              sum(pm.amount) FILTER (WHERE pm.status = 'SUCCEEDED' AND ${inPeriod('pm.paid_at', period)}) AS received,
              sum(pm.amount) FILTER (WHERE pm.status = 'REFUNDED' AND ${inPeriod('pm.refunded_at', period)}) AS refunded
       FROM payments pm WHERE ${paymentScope}
       GROUP BY pm.organization_id, pm.currency
     )
     SELECT o.name, o.slug, x.currency,
            coalesce(x.issued, 0)::int AS issued,
            ${money('x.invoiced')} AS invoiced,
            ${money('x.received')} AS received,
            ${money('x.refunded')} AS refunded,
            ${money('x.outstanding')} AS outstanding,
            ${money('x.overdue')} AS overdue
     FROM (
       SELECT organization_id, currency, inv.issued, inv.invoiced, pay.received, pay.refunded, inv.outstanding, inv.overdue
       FROM inv FULL JOIN pay USING (organization_id, currency)
     ) x
     JOIN organizations o ON o.id = x.organization_id
     ORDER BY lower(o.name), o.slug, x.currency
     LIMIT ${cap}`,
    where.params,
  )
  return result.rows.map((row) => ({
    organization: row.name,
    slug: row.slug,
    currency: row.currency,
    invoicesIssued: row.issued,
    invoiced: row.invoiced,
    received: row.received,
    refunded: row.refunded,
    outstanding: row.outstanding,
    overdue: row.overdue,
  }))
}

export const COMMERCIAL_ORGANIZATION_LIMIT = 500

/** Invoice counts per organization id: issued in the period, and unpaid now (P12 payable statuses). */
export async function invoiceCountsByOrganization(pool: Pool, scope: AnalyticsScope, range: ResolvedRange) {
  const where = scoped(scope, 'i')
  const period = periodParams(where, range)
  const payable = where.param(PAYABLE_INVOICE_STATUSES)
  const result = await pool.query<{ organization_id: string; issued: number; unpaid: number }>(
    `SELECT i.organization_id,
            count(*) FILTER (WHERE ${inPeriod('i.issued_at', period)})::int AS issued,
            count(*) FILTER (WHERE i.status = ANY(${payable}::text[]))::int AS unpaid
     FROM invoices i ${where.toSql()}
     GROUP BY i.organization_id`,
    where.params,
  )
  return new Map(result.rows.map((row) => [row.organization_id, { issued: row.issued, unpaid: row.unpaid }]))
}

export async function getCommercialAnalytics(
  pool: Pool,
  scope: AnalyticsScope,
  range: ResolvedRange,
  grants: StaffGrants,
): Promise<CommercialAnalytics> {
  const issuedWhere = scoped(scope, 'i')
  const receivedWhere = scoped(scope, 'pm')
  receivedWhere.add(`pm.status = 'SUCCEEDED'`)
  const [sections, invoicesIssued, paymentsReceived, byOrganization] = await Promise.all([
    commercialSections(pool, scope, range, grants),
    can(grants, 'commercial.invoices.read')
      ? countSeries(pool, { from: 'FROM invoices i', column: 'i.issued_at', where: issuedWhere, range })
      : null,
    can(grants, 'commercial.payments.read')
      ? countSeries(pool, { from: 'FROM payments pm', column: 'pm.paid_at', where: receivedWhere, range })
      : null,
    canReadCommercialAnalyticsReport(grants)
      ? commercialByOrganization(pool, scope, range, COMMERCIAL_ORGANIZATION_LIMIT)
      : null,
  ])
  return {
    ...sections,
    series: {
      invoicesIssued: invoicesIssued ? buildSeries(range, { invoicesIssued }) : null,
      paymentsReceived: paymentsReceived ? buildSeries(range, { paymentsReceived }) : null,
    },
    byOrganization,
  }
}
