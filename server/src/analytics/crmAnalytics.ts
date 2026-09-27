import type { StaffGrants } from '../auth/authorizationRepository.ts'
import {
  ACTIVITY_TYPES,
  CLOSED_LEAD_STATUSES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  type ActivityType,
  type LeadSource,
  type LeadStatus,
} from '../domain/types.ts'
import { SqlWhere } from '../repositories/crmQuery.ts'
import { summarizeLeads } from '../repositories/leadRepository.ts'
import type { ResolvedRange } from './dateRange.ts'
import { getStageHistory, type StageHistoryAnalytics } from './funnelAnalytics.ts'
import { addCrmScope, scopeOrganizations, type AnalyticsScope } from './scope.ts'
import {
  buildSeries,
  countSeries,
  inPeriod,
  isKey,
  periodParams,
  rate,
  zeroCounts,
  type Db,
  type Rate,
  type Series,
} from './sql.ts'

export type LeadCurrent = { total: number; open: number; byStatus: Record<LeadStatus, number> }

/** Cohort of leads created in the period, grouped by their status today. */
export type LeadPeriod = {
  created: number
  byStatus: Record<LeadStatus, number>
  bySource: Record<LeadSource, number>
  won: number
  lost: number
  /** WON / (WON + LOST) within the cohort. */
  winRate: Rate
}

export type CrmOrganizationRow = {
  organization: string
  slug: string | null
  totalLeads: number
  openLeads: number
  createdInPeriod: number
  wonOfCreated: number
  lostOfCreated: number
}

export type CrmAnalytics = {
  leads: { current: LeadCurrent; period: LeadPeriod }
  stageHistory: StageHistoryAnalytics
  companies: { total: number; createdInPeriod: number } | null
  contacts: { total: number; createdInPeriod: number } | null
  activities: { period: { total: number; byType: Record<ActivityType, number> } } | null
  series: Series<'leadsCreated'>
  byOrganization: CrmOrganizationRow[]
}

export const UNASSIGNED_LABEL = 'Unassigned intake'

const can = (grants: StaffGrants, permission: StaffGrants['permissions'][number]) => grants.permissions.includes(permission)

/** Same scope and counting rule as the staff dashboard summary, so both show identical totals. */
export async function leadCurrent(db: Db, scope: AnalyticsScope, staffUserId: string): Promise<LeadCurrent> {
  const rows = await summarizeLeads(db, { organizationIds: scope.organizationIds }, scope.filter, staffUserId)
  const byStatus = zeroCounts(LEAD_STATUSES)
  let total = 0
  for (const row of rows) {
    byStatus[row.status] = row.total
    total += row.total
  }
  const closed = CLOSED_LEAD_STATUSES.reduce((sum, status) => sum + byStatus[status], 0)
  return { total, open: total - closed, byStatus }
}

export async function leadPeriod(db: Db, scope: AnalyticsScope, range: ResolvedRange): Promise<LeadPeriod> {
  const where = new SqlWhere()
  addCrmScope(where, scope, 'l.organization_id')
  where.add(inPeriod('l.created_at', periodParams(where, range)))
  const result = await db.query<{ status: string; source: string; total: number }>(
    `SELECT l.status, l.source, count(*)::int AS total FROM leads l ${where.toSql()} GROUP BY l.status, l.source`,
    where.params,
  )
  const byStatus = zeroCounts(LEAD_STATUSES)
  const bySource = zeroCounts(LEAD_SOURCES)
  let created = 0
  for (const row of result.rows) {
    created += row.total
    if (isKey(LEAD_STATUSES, row.status)) byStatus[row.status] += row.total
    if (isKey(LEAD_SOURCES, row.source)) bySource[row.source] += row.total
  }
  return {
    created,
    byStatus,
    bySource,
    won: byStatus.WON,
    lost: byStatus.LOST,
    winRate: rate(byStatus.WON, byStatus.WON + byStatus.LOST),
  }
}

async function crmEntityCounts(db: Db, scope: AnalyticsScope, range: ResolvedRange, table: 'companies' | 'contacts') {
  const where = new SqlWhere()
  addCrmScope(where, scope, 'x.organization_id')
  const period = periodParams(where, range)
  const result = await db.query<{ total: number; period: number }>(
    `SELECT count(*)::int AS total, count(*) FILTER (WHERE ${inPeriod('x.created_at', period)})::int AS period
     FROM ${table} x ${where.toSql()}`,
    where.params,
  )
  return { total: result.rows[0]?.total ?? 0, createdInPeriod: result.rows[0]?.period ?? 0 }
}

async function activityCounts(db: Db, scope: AnalyticsScope, range: ResolvedRange) {
  const where = new SqlWhere()
  addCrmScope(where, scope, 'l.organization_id')
  where.add(inPeriod('a.created_at', periodParams(where, range)))
  const result = await db.query<{ type: string; total: number }>(
    `SELECT a.type, count(*)::int AS total
     FROM activities a JOIN leads l ON l.id = a.lead_id
     ${where.toSql()}
     GROUP BY a.type`,
    where.params,
  )
  const byType = zeroCounts(ACTIVITY_TYPES)
  let total = 0
  for (const row of result.rows) {
    total += row.total
    if (isKey(ACTIVITY_TYPES, row.type)) byType[row.type] += row.total
  }
  return { period: { total, byType } }
}

export async function crmByOrganization(db: Db, scope: AnalyticsScope, range: ResolvedRange): Promise<CrmOrganizationRow[]> {
  const where = new SqlWhere()
  addCrmScope(where, scope, 'l.organization_id')
  const period = periodParams(where, range)
  const created = inPeriod('l.created_at', period)
  const [organizations, result] = await Promise.all([
    scopeOrganizations(db, scope),
    db.query<{ organization_id: string | null; total: number; open: number; created: number; won: number; lost: number }>(
      `SELECT l.organization_id,
              count(*)::int AS total,
              count(*) FILTER (WHERE l.status NOT IN ('WON', 'LOST'))::int AS open,
              count(*) FILTER (WHERE ${created})::int AS created,
              count(*) FILTER (WHERE ${created} AND l.status = 'WON')::int AS won,
              count(*) FILTER (WHERE ${created} AND l.status = 'LOST')::int AS lost
       FROM leads l
       ${where.toSql()}
       GROUP BY l.organization_id`,
      where.params,
    ),
  ])
  const byId = new Map(result.rows.map((row) => [row.organization_id ?? '', row]))
  const toRow = (organization: string, slug: string | null, id: string): CrmOrganizationRow => {
    const row = byId.get(id)
    return {
      organization,
      slug,
      totalLeads: row?.total ?? 0,
      openLeads: row?.open ?? 0,
      createdInPeriod: row?.created ?? 0,
      wonOfCreated: row?.won ?? 0,
      lostOfCreated: row?.lost ?? 0,
    }
  }
  const rows = organizations.map((organization) => toRow(organization.name, organization.slug, organization.id))
  if (!scope.filter || scope.filter === 'unassigned') rows.push(toRow(UNASSIGNED_LABEL, null, ''))
  return rows
}

export async function getCrmAnalytics(
  db: Db,
  input: { scope: AnalyticsScope; range: ResolvedRange; grants: StaffGrants; staffUserId: string },
): Promise<CrmAnalytics> {
  const { scope, range, grants } = input
  const seriesWhere = new SqlWhere()
  addCrmScope(seriesWhere, scope, 'l.organization_id')
  const [current, period, stageHistory, companies, contacts, activities, leadsCreated, byOrganization] = await Promise.all([
    leadCurrent(db, scope, input.staffUserId),
    leadPeriod(db, scope, range),
    getStageHistory(db, scope, range),
    can(grants, 'crm.companies.read') ? crmEntityCounts(db, scope, range, 'companies') : null,
    can(grants, 'crm.contacts.read') ? crmEntityCounts(db, scope, range, 'contacts') : null,
    can(grants, 'crm.activities.read') ? activityCounts(db, scope, range) : null,
    countSeries(db, { from: 'FROM leads l', column: 'l.created_at', where: seriesWhere, range }),
    crmByOrganization(db, scope, range),
  ])
  return {
    leads: { current, period },
    stageHistory,
    companies,
    contacts,
    activities,
    series: buildSeries(range, { leadsCreated }),
    byOrganization,
  }
}
