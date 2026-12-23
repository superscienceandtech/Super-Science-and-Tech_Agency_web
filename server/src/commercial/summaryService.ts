import type { StaffGrants } from '../auth/authorizationRepository.ts'
import type { Pool } from '../db/pool.ts'
import { SqlWhere } from '../repositories/crmQuery.ts'
import { addCommercialScope, type CommercialScope } from './scope.ts'
import {
  CONTRACT_STATUSES,
  INVOICE_STATUSES,
  PAYMENT_STATUSES,
  PROPOSAL_STATUSES,
  type ContractStatus,
  type InvoiceStatus,
  type PaymentStatus,
  type ProposalStatus,
} from './types.ts'

export type CurrencyAmount = { currency: string; amount: string; count: number }

type Table = 'commercial_accounts' | 'proposals' | 'contracts' | 'invoices' | 'payments'

async function countByStatus<S extends string>(
  pool: Pool,
  table: Table,
  statuses: readonly S[],
  scope: CommercialScope,
  organizationId: string | undefined,
): Promise<Record<S, number>> {
  const where = new SqlWhere()
  addCommercialScope(where, scope, 't.organization_id', organizationId)
  const result = await pool.query<{ status: S; total: string }>(
    `SELECT t.status, count(*)::text AS total FROM ${table} t ${where.toSql()} GROUP BY t.status`,
    where.params,
  )
  const counts = Object.fromEntries(statuses.map((status) => [status, 0])) as Record<S, number>
  for (const row of result.rows) counts[row.status] = Number(row.total)
  return counts
}

/** Sums one NUMERIC column per currency. Currencies are never added together or converted. */
async function sumByCurrency(
  pool: Pool,
  table: Table,
  column: 'total' | 'amount_due' | 'amount',
  statuses: readonly string[],
  scope: CommercialScope,
  organizationId: string | undefined,
  extra = '',
): Promise<CurrencyAmount[]> {
  const where = new SqlWhere()
  addCommercialScope(where, scope, 't.organization_id', organizationId)
  where.add(`t.status = ANY(${where.param(statuses)}::text[])`)
  if (extra) where.add(extra)
  const result = await pool.query<{ currency: string; amount: string; total: string }>(
    `SELECT t.currency, sum(t.${column})::numeric(18, 2)::text AS amount, count(*)::text AS total
     FROM ${table} t ${where.toSql()}
     GROUP BY t.currency ORDER BY t.currency`,
    where.params,
  )
  return result.rows.map((row) => ({ currency: row.currency, amount: row.amount, count: Number(row.total) }))
}

function can(grants: StaffGrants, permission: StaffGrants['permissions'][number]) {
  return grants.permissions.includes(permission)
}

export async function getCommercialSummary(
  pool: Pool,
  scope: CommercialScope,
  organizationId: string | undefined,
  grants: StaffGrants,
) {
  const [accounts, proposals, contracts, invoices, payments] = await Promise.all([
    can(grants, 'commercial.accounts.read')
      ? countByStatus(pool, 'commercial_accounts', ['ACTIVE', 'INACTIVE'] as const, scope, organizationId)
      : null,
    can(grants, 'commercial.proposals.read')
      ? Promise.all([
          countByStatus<ProposalStatus>(pool, 'proposals', PROPOSAL_STATUSES, scope, organizationId),
          sumByCurrency(pool, 'proposals', 'total', ['SENT', 'VIEWED'], scope, organizationId),
        ]).then(([byStatus, openValue]) => ({ byStatus, openValue }))
      : null,
    can(grants, 'commercial.contracts.read')
      ? countByStatus<ContractStatus>(pool, 'contracts', CONTRACT_STATUSES, scope, organizationId).then((byStatus) => ({
          byStatus,
        }))
      : null,
    can(grants, 'commercial.invoices.read')
      ? Promise.all([
          countByStatus<InvoiceStatus>(pool, 'invoices', INVOICE_STATUSES, scope, organizationId),
          sumByCurrency(pool, 'invoices', 'amount_due', ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'], scope, organizationId),
          sumByCurrency(pool, 'invoices', 'amount_due', ['OVERDUE'], scope, organizationId),
        ]).then(([byStatus, outstanding, overdue]) => ({ byStatus, outstanding, overdue }))
      : null,
    can(grants, 'commercial.payments.read')
      ? Promise.all([
          countByStatus<PaymentStatus>(pool, 'payments', PAYMENT_STATUSES, scope, organizationId),
          sumByCurrency(pool, 'payments', 'amount', ['SUCCEEDED'], scope, organizationId),
        ]).then(([byStatus, received]) => ({ byStatus, received }))
      : null,
  ])
  return {
    organizationId: organizationId ?? null,
    accounts: accounts ? { total: accounts.ACTIVE + accounts.INACTIVE, active: accounts.ACTIVE } : null,
    proposals,
    contracts,
    invoices,
    payments,
  }
}
