import { SqlWhere } from '../repositories/crmQuery.ts'
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from '../support/types.ts'
import type { ResolvedRange } from './dateRange.ts'
import { addOrganizationScope, scopeOrganizations, type AnalyticsScope } from './scope.ts'
import { getSlaAnalytics, type SlaAnalytics } from './slaAnalytics.ts'
import { buildSeries, countSeries, inPeriod, isKey, periodParams, zeroCounts, type Db, type Series } from './sql.ts'

/** Tickets that still need work. RESOLVED and CLOSED are not open. */
export const OPEN_TICKET_STATUSES: readonly TicketStatus[] = ['NEW', 'OPEN', 'PENDING']

export type TicketCounts = {
  current: {
    total: number
    open: number
    byStatus: Record<TicketStatus, number>
    openByPriority: Record<TicketPriority, number>
  }
  period: {
    created: number
    byPriority: Record<TicketPriority, number>
    byCategory: Record<TicketCategory, number>
    /** Tickets whose latest resolution (resolved_at) falls in the period. Reopening clears it. */
    resolved: number
    closed: number
  }
}

/** resolved_at − created_at over tickets resolved in the period. No SLA is implied. */
export type Resolution = { sampleSize: number; averageSeconds: number | null }

/** First staff reply − creation, over client-opened tickets whose first staff reply falls in the period. Calendar time. */
export type FirstResponse = { sampleSize: number; averageSeconds: number | null }

export type SupportOrganizationRow = {
  organization: string
  slug: string
  createdInPeriod: number
  resolvedInPeriod: number
  open: number
  pending: number
  averageResolutionSeconds: number | null
}

export type SupportAnalytics = {
  tickets: TicketCounts & { period: TicketCounts['period'] & { resolution: Resolution; firstResponse: FirstResponse } }
  sla: SlaAnalytics
  series: Series<'created' | 'resolved'>
  byOrganization: SupportOrganizationRow[]
}

export async function ticketCounts(db: Db, scope: AnalyticsScope, range: ResolvedRange): Promise<TicketCounts> {
  const where = new SqlWhere()
  addOrganizationScope(where, scope, 't.organization_id')
  const period = periodParams(where, range)
  const result = await db.query<{
    status: string
    priority: string
    category: string
    total: number
    created: number
    resolved: number
    closed: number
  }>(
    `SELECT t.status, t.priority, t.category, count(*)::int AS total,
            count(*) FILTER (WHERE ${inPeriod('t.created_at', period)})::int AS created,
            count(*) FILTER (WHERE ${inPeriod('t.resolved_at', period)})::int AS resolved,
            count(*) FILTER (WHERE ${inPeriod('t.closed_at', period)})::int AS closed
     FROM support_tickets t ${where.toSql()}
     GROUP BY t.status, t.priority, t.category`,
    where.params,
  )
  const byStatus = zeroCounts(TICKET_STATUSES)
  const openByPriority = zeroCounts(TICKET_PRIORITIES)
  const byPriority = zeroCounts(TICKET_PRIORITIES)
  const byCategory = zeroCounts(TICKET_CATEGORIES)
  let total = 0
  let created = 0
  let resolved = 0
  let closed = 0
  for (const row of result.rows) {
    total += row.total
    created += row.created
    resolved += row.resolved
    closed += row.closed
    if (isKey(TICKET_STATUSES, row.status)) {
      byStatus[row.status] += row.total
      if (OPEN_TICKET_STATUSES.includes(row.status) && isKey(TICKET_PRIORITIES, row.priority)) {
        openByPriority[row.priority] += row.total
      }
    }
    if (isKey(TICKET_PRIORITIES, row.priority)) byPriority[row.priority] += row.created
    if (isKey(TICKET_CATEGORIES, row.category)) byCategory[row.category] += row.created
  }
  const open = OPEN_TICKET_STATUSES.reduce((sum, status) => sum + byStatus[status], 0)
  return {
    current: { total, open, byStatus, openByPriority },
    period: { created, byPriority, byCategory, resolved, closed },
  }
}

const RESOLUTION_SECONDS = `extract(epoch FROM (t.resolved_at - t.created_at))`

export async function ticketResolution(db: Db, scope: AnalyticsScope, range: ResolvedRange): Promise<Resolution> {
  const where = new SqlWhere()
  addOrganizationScope(where, scope, 't.organization_id')
  where.add(inPeriod('t.resolved_at', periodParams(where, range)))
  where.add('t.resolved_at >= t.created_at')
  const result = await db.query<{ sample: number; average: string | null }>(
    `SELECT count(*)::int AS sample, round(avg(${RESOLUTION_SECONDS}))::text AS average
     FROM support_tickets t ${where.toSql()}`,
    where.params,
  )
  const row = result.rows[0]
  return { sampleSize: row?.sample ?? 0, averageSeconds: !row || row.average === null ? null : Number(row.average) }
}

export async function ticketFirstResponse(db: Db, scope: AnalyticsScope, range: ResolvedRange): Promise<FirstResponse> {
  const where = new SqlWhere()
  addOrganizationScope(where, scope, 't.organization_id')
  where.add(`t.creator_type = 'CLIENT'`)
  where.add(inPeriod('fr.first_at', periodParams(where, range)))
  const result = await db.query<{ sample: number; average: string | null }>(
    `SELECT count(*)::int AS sample, round(avg(extract(epoch FROM (fr.first_at - t.created_at))))::text AS average
     FROM support_tickets t
     JOIN LATERAL (
       SELECT min(m.created_at) AS first_at FROM support_ticket_messages m
       WHERE m.ticket_id = t.id AND m.sender_type = 'STAFF'
     ) fr ON fr.first_at IS NOT NULL
     ${where.toSql()}`,
    where.params,
  )
  const row = result.rows[0]
  return { sampleSize: row?.sample ?? 0, averageSeconds: !row || row.average === null ? null : Number(row.average) }
}

export async function supportByOrganization(
  db: Db,
  scope: AnalyticsScope,
  range: ResolvedRange,
): Promise<SupportOrganizationRow[]> {
  const where = new SqlWhere()
  addOrganizationScope(where, scope, 't.organization_id')
  const period = periodParams(where, range)
  const open = where.param(OPEN_TICKET_STATUSES)
  const resolvedInPeriod = inPeriod('t.resolved_at', period)
  const [organizations, result] = await Promise.all([
    scopeOrganizations(db, scope),
    db.query<{ organization_id: string; created: number; resolved: number; open: number; pending: number; average: string | null }>(
      `SELECT t.organization_id,
              count(*) FILTER (WHERE ${inPeriod('t.created_at', period)})::int AS created,
              count(*) FILTER (WHERE ${resolvedInPeriod})::int AS resolved,
              count(*) FILTER (WHERE t.status = ANY(${open}::text[]))::int AS open,
              count(*) FILTER (WHERE t.status = 'PENDING')::int AS pending,
              round(avg(${RESOLUTION_SECONDS}) FILTER (WHERE ${resolvedInPeriod} AND t.resolved_at >= t.created_at))::text AS average
       FROM support_tickets t ${where.toSql()}
       GROUP BY t.organization_id`,
      where.params,
    ),
  ])
  const byId = new Map(result.rows.map((row) => [row.organization_id, row]))
  return organizations.map((organization) => {
    const row = byId.get(organization.id)
    return {
      organization: organization.name,
      slug: organization.slug,
      createdInPeriod: row?.created ?? 0,
      resolvedInPeriod: row?.resolved ?? 0,
      open: row?.open ?? 0,
      pending: row?.pending ?? 0,
      averageResolutionSeconds: row?.average ? Number(row.average) : null,
    }
  })
}

export async function getSupportAnalytics(db: Db, scope: AnalyticsScope, range: ResolvedRange): Promise<SupportAnalytics> {
  const createdWhere = new SqlWhere()
  addOrganizationScope(createdWhere, scope, 't.organization_id')
  const resolvedWhere = new SqlWhere()
  addOrganizationScope(resolvedWhere, scope, 't.organization_id')
  const [counts, resolution, firstResponse, sla, created, resolved, byOrganization] = await Promise.all([
    ticketCounts(db, scope, range),
    ticketResolution(db, scope, range),
    ticketFirstResponse(db, scope, range),
    getSlaAnalytics(db, scope, range),
    countSeries(db, { from: 'FROM support_tickets t', column: 't.created_at', where: createdWhere, range }),
    countSeries(db, { from: 'FROM support_tickets t', column: 't.resolved_at', where: resolvedWhere, range }),
    supportByOrganization(db, scope, range),
  ])
  return {
    tickets: { current: counts.current, period: { ...counts.period, resolution, firstResponse } },
    sla,
    series: buildSeries(range, { created, resolved }),
    byOrganization,
  }
}
