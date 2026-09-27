import type { StaffGrants } from '../auth/authorizationRepository.ts'
import type { LeadStatus } from '../domain/types.ts'
import type { Pool } from '../db/pool.ts'
import type { TicketPriority } from '../support/types.ts'
import { commercialSections } from './commercialAnalytics.ts'
import { leadCurrent, leadPeriod } from './crmAnalytics.ts'
import type { ResolvedRange } from './dateRange.ts'
import { projectSummary } from './projectAnalytics.ts'
import type { AnalyticsScope } from './scope.ts'
import type { CurrencyAmount, Rate } from './sql.ts'
import { ticketCounts } from './supportAnalytics.ts'

export type DashboardAnalytics = {
  crm: {
    totalLeads: number
    openLeads: number
    pipeline: Record<LeadStatus, number>
    createdInPeriod: number
    wonOfCreated: number
    lostOfCreated: number
    winRate: Rate
  } | null
  projects: {
    total: number
    planned: number
    active: number
    onHold: number
    completed: number
    cancelled: number
    milestoneCompletion: Rate
    overdueMilestones: number
  } | null
  support: {
    open: number
    new: number
    pending: number
    openByPriority: Record<TicketPriority, number>
    createdInPeriod: number
    resolvedInPeriod: number
    closedInPeriod: number
  } | null
  commercial: {
    proposals: { sentInPeriod: number; acceptedInPeriod: number } | null
    contracts: { active: number } | null
    invoices: { issuedInPeriod: number; invoicedInPeriod: CurrencyAmount[]; outstanding: CurrencyAmount[] } | null
    payments: { receivedInPeriod: CurrencyAmount[] } | null
  } | null
}

const can = (grants: StaffGrants, permission: StaffGrants['permissions'][number]) => grants.permissions.includes(permission)

/**
 * Headline figures reuse the domain analytics functions. A section appears only when the caller
 * holds the domain read permission, so the dashboard never shows more than the role can already read.
 * Projects and commercial also need their analytics permission (SALES reads proposals but not commercial analytics).
 */
export async function getDashboardAnalytics(
  pool: Pool,
  input: { scope: AnalyticsScope; range: ResolvedRange; grants: StaffGrants; staffUserId: string },
): Promise<DashboardAnalytics> {
  const { scope, range, grants } = input
  const commercialAllowed =
    can(grants, 'analytics.commercial.read') &&
    grants.permissions.some((permission) =>
      ['commercial.proposals.read', 'commercial.contracts.read', 'commercial.invoices.read', 'commercial.payments.read'].includes(
        permission,
      ),
    )
  const [current, period, projects, tickets, commercial] = await Promise.all([
    can(grants, 'crm.leads.read') ? leadCurrent(pool, scope, input.staffUserId) : null,
    can(grants, 'crm.leads.read') ? leadPeriod(pool, scope, range) : null,
    can(grants, 'analytics.projects.read') ? projectSummary(pool, scope, range) : null,
    can(grants, 'support.tickets.read') ? ticketCounts(pool, scope, range) : null,
    commercialAllowed ? commercialSections(pool, scope, range, grants) : null,
  ])
  return {
    crm:
      current && period
        ? {
            totalLeads: current.total,
            openLeads: current.open,
            pipeline: current.byStatus,
            createdInPeriod: period.created,
            wonOfCreated: period.won,
            lostOfCreated: period.lost,
            winRate: period.winRate,
          }
        : null,
    projects: projects
      ? {
          total: projects.projects.current.total,
          planned: projects.projects.current.byStatus.PLANNED,
          active: projects.projects.current.byStatus.ACTIVE,
          onHold: projects.projects.current.byStatus.ON_HOLD,
          completed: projects.projects.current.byStatus.COMPLETED,
          cancelled: projects.projects.current.byStatus.CANCELLED,
          milestoneCompletion: projects.milestones.current.completion,
          overdueMilestones: projects.milestones.current.overdue,
        }
      : null,
    support: tickets
      ? {
          open: tickets.current.open,
          new: tickets.current.byStatus.NEW,
          pending: tickets.current.byStatus.PENDING,
          openByPriority: tickets.current.openByPriority,
          createdInPeriod: tickets.period.created,
          resolvedInPeriod: tickets.period.resolved,
          closedInPeriod: tickets.period.closed,
        }
      : null,
    commercial: commercial
      ? {
          proposals: commercial.proposals
            ? { sentInPeriod: commercial.proposals.period.sent, acceptedInPeriod: commercial.proposals.period.accepted }
            : null,
          contracts: commercial.contracts ? { active: commercial.contracts.current.active } : null,
          invoices: commercial.invoices
            ? {
                issuedInPeriod: commercial.invoices.period.issued,
                invoicedInPeriod: commercial.invoices.period.invoiced,
                outstanding: commercial.invoices.current.outstanding,
              }
            : null,
          payments: commercial.payments ? { receivedInPeriod: commercial.payments.period.received } : null,
        }
      : null,
  }
}
