import { SqlWhere } from '../repositories/crmQuery.ts'
import { listSlaPolicies, policyCalendar, type SlaPolicy } from '../support/slaPolicy.ts'
import { BusinessClock } from '../time/businessHours.ts'
import type { ResolvedRange } from './dateRange.ts'
import { organizationPredicate, scopeOrganizations, type AnalyticsScope } from './scope.ts'
import { inPeriod, periodParams, rate, type Db, type Rate } from './sql.ts'

/**
 * SLA outcomes for tickets created in the period, evaluated as of the request time against each
 * organization's own policy. Organizations without an enabled policy are reported as not configured:
 * their tickets are never counted as met, breached, or zero.
 */

/** Tickets evaluated per request. Above this the figures are refused rather than sampled. */
export const SLA_TICKET_LIMIT = 5000

export type SlaOutcome = {
  met: number
  breached: number
  /** No outcome yet: still inside the target with no response or resolution. */
  pending: number
  /** met / (met + breached). Pending tickets are not in the denominator. */
  metRate: Rate
  /** Average business seconds over tickets with a recorded response or resolution. */
  averageBusinessSeconds: number | null
}

export type SlaResolutionOutcome = SlaOutcome & {
  /** Closed without a recorded resolution (NEW/OPEN/PENDING → CLOSED); no resolution time exists. */
  excluded: number
}

export type SlaOrganizationRow = {
  organization: string
  slug: string
  configured: boolean
  policy: {
    enabled: boolean
    timezone: string
    firstResponseMinutes: number
    resolutionMinutes: number
    effectiveFrom: string
  } | null
  evaluatedTickets: number
  /** Client-opened tickets only: a staff-opened ticket has no first response to wait for. */
  firstResponse: SlaOutcome | null
  resolution: SlaResolutionOutcome | null
}

export type SlaAnalytics = {
  status: 'NOT_CONFIGURED' | 'AVAILABLE' | 'VOLUME_LIMIT'
  limit: number
  evaluatedTickets: number
  firstResponse: SlaOutcome | null
  resolution: SlaResolutionOutcome | null
  byOrganization: SlaOrganizationRow[]
}

export type TicketRow = {
  organization_id: string
  creator_type: 'CLIENT' | 'STAFF'
  status: string
  created_at: Date
  resolved_at: Date | null
  first_staff_reply_at: Date | null
}

export type Tally = { met: number; breached: number; pending: number; excluded: number; seconds: number; completed: number }

export const emptyTally = (): Tally => ({ met: 0, breached: 0, pending: 0, excluded: 0, seconds: 0, completed: 0 })

function outcome(tally: Tally): SlaOutcome {
  return {
    met: tally.met,
    breached: tally.breached,
    pending: tally.pending,
    metRate: rate(tally.met, tally.met + tally.breached),
    averageBusinessSeconds: tally.completed > 0 ? Math.round(tally.seconds / tally.completed) : null,
  }
}

/** Judges one target. `end` is the response or resolution time, or null while still waiting. */
export function judge(tally: Tally, clock: BusinessClock, start: Date, end: Date | null, asOf: Date, targetMinutes: number) {
  const target = targetMinutes * 60
  if (end) {
    const seconds = clock.seconds(start, end)
    tally.seconds += seconds
    tally.completed += 1
    if (seconds <= target) tally.met += 1
    else tally.breached += 1
    return
  }
  if (clock.seconds(start, asOf, target) > target) tally.breached += 1
  else tally.pending += 1
}

export function evaluateTickets(policy: SlaPolicy, tickets: readonly TicketRow[], asOf: Date) {
  const clock = new BusinessClock(policyCalendar(policy))
  const first = emptyTally()
  const resolution = emptyTally()
  for (const ticket of tickets) {
    if (ticket.creator_type === 'CLIENT') {
      judge(first, clock, ticket.created_at, ticket.first_staff_reply_at, asOf, policy.firstResponseMinutes)
    }
    if (!ticket.resolved_at && ticket.status === 'CLOSED') resolution.excluded += 1
    else judge(resolution, clock, ticket.created_at, ticket.resolved_at, asOf, policy.resolutionMinutes)
  }
  return { first, resolution }
}

function add(target: Tally, source: Tally) {
  target.met += source.met
  target.breached += source.breached
  target.pending += source.pending
  target.excluded += source.excluded
  target.seconds += source.seconds
  target.completed += source.completed
}

export async function getSlaAnalytics(db: Db, scope: AnalyticsScope, range: ResolvedRange): Promise<SlaAnalytics> {
  const organizations = await scopeOrganizations(db, scope)
  const policies = await listSlaPolicies(
    db,
    organizations.map((organization) => organization.id),
  )
  const enabled = [...policies.values()].filter((policy) => policy.enabled)
  const unconfigured = (organization: { name: string; slug: string; id: string }): SlaOrganizationRow => {
    const policy = policies.get(organization.id)
    return {
      organization: organization.name,
      slug: organization.slug,
      configured: false,
      policy: policy
        ? {
            enabled: policy.enabled,
            timezone: policy.timezone,
            firstResponseMinutes: policy.firstResponseMinutes,
            resolutionMinutes: policy.resolutionMinutes,
            effectiveFrom: policy.effectiveFrom,
          }
        : null,
      evaluatedTickets: 0,
      firstResponse: null,
      resolution: null,
    }
  }
  if (enabled.length === 0) {
    return {
      status: 'NOT_CONFIGURED',
      limit: SLA_TICKET_LIMIT,
      evaluatedTickets: 0,
      firstResponse: null,
      resolution: null,
      byOrganization: organizations.map(unconfigured),
    }
  }

  const where = new SqlWhere()
  where.add(organizationPredicate(where, scope, 't.organization_id'))
  where.add(inPeriod('t.created_at', periodParams(where, range)))
  where.add('t.created_at >= p.effective_from')
  const limit = where.param(SLA_TICKET_LIMIT + 1)
  const result = await db.query<TicketRow>(
    `SELECT t.organization_id, t.creator_type, t.status, t.created_at, t.resolved_at,
            (SELECT min(m.created_at) FROM support_ticket_messages m
             WHERE m.ticket_id = t.id AND m.sender_type = 'STAFF') AS first_staff_reply_at
     FROM support_tickets t
     JOIN support_sla_policies p ON p.organization_id = t.organization_id AND p.enabled
     ${where.toSql()}
     ORDER BY t.created_at, t.id
     LIMIT ${limit}::int`,
    where.params,
  )
  if (result.rows.length > SLA_TICKET_LIMIT) {
    return {
      status: 'VOLUME_LIMIT',
      limit: SLA_TICKET_LIMIT,
      evaluatedTickets: 0,
      firstResponse: null,
      resolution: null,
      byOrganization: organizations.map(unconfigured),
    }
  }

  const asOf = new Date(range.asOf)
  const byOrganizationTickets = new Map<string, TicketRow[]>()
  for (const row of result.rows) {
    const list = byOrganizationTickets.get(row.organization_id) ?? []
    list.push(row)
    byOrganizationTickets.set(row.organization_id, list)
  }
  const totalFirst = emptyTally()
  const totalResolution = emptyTally()
  const byOrganization = organizations.map((organization): SlaOrganizationRow => {
    const policy = policies.get(organization.id)
    if (!policy || !policy.enabled) return unconfigured(organization)
    const tickets = byOrganizationTickets.get(organization.id) ?? []
    const { first, resolution } = evaluateTickets(policy, tickets, asOf)
    add(totalFirst, first)
    add(totalResolution, resolution)
    return {
      ...unconfigured(organization),
      configured: true,
      evaluatedTickets: tickets.length,
      firstResponse: outcome(first),
      resolution: { ...outcome(resolution), excluded: resolution.excluded },
    }
  })
  return {
    status: 'AVAILABLE',
    limit: SLA_TICKET_LIMIT,
    evaluatedTickets: result.rows.length,
    firstResponse: outcome(totalFirst),
    resolution: { ...outcome(totalResolution), excluded: totalResolution.excluded },
    byOrganization,
  }
}
