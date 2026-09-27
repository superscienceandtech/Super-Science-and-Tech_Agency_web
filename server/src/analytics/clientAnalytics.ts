import type { ClientPermission } from '../client/permissions.ts'
import {
  getClientCommercialSummary,
  INVOICE_VISIBLE,
  PAYMENT_VISIBLE,
  PROPOSAL_VISIBLE,
} from '../commercial/clientService.ts'
import type { Pool } from '../db/pool.ts'
import type { MilestoneStatus, ProjectStatus } from '../portal/types.ts'
import type { TicketStatus } from '../support/types.ts'
import type { ResolvedRange } from './dateRange.ts'
import { projectSummary } from './projectAnalytics.ts'
import { clientAnalyticsScope } from './scope.ts'
import type { CurrencyAmount, Rate } from './sql.ts'
import { ticketCounts } from './supportAnalytics.ts'

/**
 * Organization-only summary for the client portal. It reuses the staff project and support
 * counters with a single-organization scope and the P12 client visibility rules for commercial
 * documents. No staff identities, internal notes, CRM data, or cross-organization figures appear.
 */
export type ClientAnalytics = {
  organization: { name: string }
  projects: {
    total: number
    byStatus: Record<ProjectStatus, number>
    milestones: {
      total: number
      byStatus: Record<MilestoneStatus, number>
      overdue: number
      completion: Rate
      completedInPeriod: number
    }
  } | null
  support: {
    open: number
    byStatus: Record<TicketStatus, number>
    createdInPeriod: number
    resolvedInPeriod: number
  } | null
  proposals: { byStatus: Record<string, number>; receivedInPeriod: number } | null
  contracts: { byStatus: Record<string, number>; active: number } | null
  invoices: { byStatus: Record<string, number>; outstanding: CurrencyAmount[]; issuedInPeriod: number } | null
  payments: { receivedInPeriod: CurrencyAmount[] } | null
}

async function visibleCount(pool: Pool, sql: string, organizationId: string, range: ResolvedRange) {
  const result = await pool.query<{ total: number }>(sql, [organizationId, range.start, range.end])
  return result.rows[0]?.total ?? 0
}

export async function getClientAnalytics(
  pool: Pool,
  input: { organizationId: string; range: ResolvedRange; permissions: readonly ClientPermission[] },
): Promise<ClientAnalytics> {
  const { organizationId, range, permissions } = input
  const can = (permission: ClientPermission) => permissions.includes(permission)
  const scope = clientAnalyticsScope(organizationId)
  const commercialVisible = ['portal.proposals.read', 'portal.contracts.read', 'portal.invoices.read', 'portal.payments.read'].some(
    (permission) => can(permission as ClientPermission),
  )
  const [organization, projects, tickets, commercial, proposalsReceived, invoicesIssued, paymentsReceived] = await Promise.all([
    pool.query<{ name: string }>('SELECT name FROM organizations WHERE id = $1', [organizationId]),
    can('portal.projects.read') ? projectSummary(pool, scope, range) : null,
    can('portal.support.read') ? ticketCounts(pool, scope, range) : null,
    commercialVisible ? getClientCommercialSummary(pool, organizationId, permissions) : null,
    can('portal.proposals.read')
      ? visibleCount(
          pool,
          `SELECT count(*)::int AS total FROM proposals p
           WHERE ${PROPOSAL_VISIBLE} AND p.sent_at >= $2::timestamptz AND p.sent_at < $3::timestamptz`,
          organizationId,
          range,
        )
      : null,
    can('portal.invoices.read')
      ? visibleCount(
          pool,
          `SELECT count(*)::int AS total FROM invoices i
           WHERE ${INVOICE_VISIBLE} AND i.issued_at >= $2::timestamptz AND i.issued_at < $3::timestamptz`,
          organizationId,
          range,
        )
      : null,
    can('portal.payments.read')
      ? pool
          .query<{ currency: string; amount: string; total: number }>(
            `SELECT pm.currency, sum(pm.amount)::numeric(18, 2)::text AS amount, count(*)::int AS total
             FROM payments pm JOIN invoices i ON i.id = pm.invoice_id
             WHERE ${PAYMENT_VISIBLE} AND pm.status = 'SUCCEEDED'
               AND pm.paid_at >= $2::timestamptz AND pm.paid_at < $3::timestamptz
             GROUP BY pm.currency ORDER BY pm.currency`,
            [organizationId, range.start, range.end],
          )
          .then((result) => result.rows.map((row) => ({ currency: row.currency, amount: row.amount, count: row.total })))
      : null,
  ])
  return {
    organization: { name: organization.rows[0]?.name ?? '' },
    projects: projects
      ? {
          total: projects.projects.current.total,
          byStatus: projects.projects.current.byStatus,
          milestones: {
            total: projects.milestones.current.total,
            byStatus: projects.milestones.current.byStatus,
            overdue: projects.milestones.current.overdue,
            completion: projects.milestones.current.completion,
            completedInPeriod: projects.milestones.period.completed,
          },
        }
      : null,
    support: tickets
      ? {
          open: tickets.current.open,
          byStatus: tickets.current.byStatus,
          createdInPeriod: tickets.period.created,
          resolvedInPeriod: tickets.period.resolved,
        }
      : null,
    proposals:
      commercial?.proposals && proposalsReceived !== null
        ? { byStatus: commercial.proposals.byStatus, receivedInPeriod: proposalsReceived }
        : null,
    contracts: commercial?.contracts
      ? { byStatus: commercial.contracts.byStatus, active: commercial.contracts.byStatus.ACTIVE ?? 0 }
      : null,
    invoices:
      commercial?.invoices && invoicesIssued !== null
        ? {
            byStatus: commercial.invoices.byStatus,
            outstanding: commercial.invoices.outstanding,
            issuedInPeriod: invoicesIssued,
          }
        : null,
    payments: paymentsReceived ? { receivedInPeriod: paymentsReceived } : null,
  }
}
