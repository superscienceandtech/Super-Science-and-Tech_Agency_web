import { MILESTONE_STATUSES, PROJECT_STATUSES, type MilestoneStatus, type ProjectStatus } from '../portal/types.ts'
import { SqlWhere } from '../repositories/crmQuery.ts'
import type { ResolvedRange } from './dateRange.ts'
import { addOrganizationScope, scopeOrganizations, type AnalyticsScope } from './scope.ts'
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

/** Milestones not yet completed or cancelled whose due time has passed. */
const OVERDUE_STATUSES: readonly MilestoneStatus[] = ['PLANNED', 'ACTIVE']

export type ProjectSummary = {
  projects: { current: { total: number; byStatus: Record<ProjectStatus, number> }; period: { created: number } }
  milestones: {
    current: {
      total: number
      byStatus: Record<MilestoneStatus, number>
      overdue: number
      /** COMPLETED / (all milestones − CANCELLED). */
      completion: Rate
    }
    period: { completed: number }
  }
}

export type ProjectOrganizationRow = {
  organization: string
  slug: string
  totalProjects: number
  planned: number
  active: number
  onHold: number
  completed: number
  cancelled: number
  milestones: number
  milestonesCompleted: number
  overdueMilestones: number
  milestonesCompletedInPeriod: number
}

export type ProjectAnalytics = ProjectSummary & {
  series: Series<'projectsCreated' | 'milestonesCompleted'>
  byOrganization: ProjectOrganizationRow[]
}

export async function projectSummary(db: Db, scope: AnalyticsScope, range: ResolvedRange): Promise<ProjectSummary> {
  const projectWhere = new SqlWhere()
  addOrganizationScope(projectWhere, scope, 'p.organization_id')
  const projectPeriod = periodParams(projectWhere, range)
  const milestoneWhere = new SqlWhere()
  addOrganizationScope(milestoneWhere, scope, 'p.organization_id')
  const milestonePeriod = periodParams(milestoneWhere, range)
  const asOf = milestoneWhere.param(range.asOf)
  const overdue = milestoneWhere.param(OVERDUE_STATUSES)
  const [projects, milestones] = await Promise.all([
    db.query<{ status: string; total: number; created: number }>(
      `SELECT p.status, count(*)::int AS total,
              count(*) FILTER (WHERE ${inPeriod('p.created_at', projectPeriod)})::int AS created
       FROM projects p ${projectWhere.toSql()}
       GROUP BY p.status`,
      projectWhere.params,
    ),
    db.query<{ status: string; total: number; overdue: number; completed: number }>(
      `SELECT m.status, count(*)::int AS total,
              count(*) FILTER (WHERE m.due_at < ${asOf}::timestamptz AND m.status = ANY(${overdue}::text[]))::int AS overdue,
              count(*) FILTER (WHERE m.status = 'COMPLETED' AND ${inPeriod('m.completed_at', milestonePeriod)})::int AS completed
       FROM project_milestones m JOIN projects p ON p.id = m.project_id
       ${milestoneWhere.toSql()}
       GROUP BY m.status`,
      milestoneWhere.params,
    ),
  ])
  const projectStatus = zeroCounts(PROJECT_STATUSES)
  let projectTotal = 0
  let created = 0
  for (const row of projects.rows) {
    projectTotal += row.total
    created += row.created
    if (isKey(PROJECT_STATUSES, row.status)) projectStatus[row.status] += row.total
  }
  const milestoneStatus = zeroCounts(MILESTONE_STATUSES)
  let milestoneTotal = 0
  let overdueTotal = 0
  let completedInPeriod = 0
  for (const row of milestones.rows) {
    milestoneTotal += row.total
    overdueTotal += row.overdue
    completedInPeriod += row.completed
    if (isKey(MILESTONE_STATUSES, row.status)) milestoneStatus[row.status] += row.total
  }
  return {
    projects: { current: { total: projectTotal, byStatus: projectStatus }, period: { created } },
    milestones: {
      current: {
        total: milestoneTotal,
        byStatus: milestoneStatus,
        overdue: overdueTotal,
        completion: rate(milestoneStatus.COMPLETED, milestoneTotal - milestoneStatus.CANCELLED),
      },
      period: { completed: completedInPeriod },
    },
  }
}

export async function projectsByOrganization(
  db: Db,
  scope: AnalyticsScope,
  range: ResolvedRange,
): Promise<ProjectOrganizationRow[]> {
  const projectWhere = new SqlWhere()
  addOrganizationScope(projectWhere, scope, 'p.organization_id')
  const milestoneWhere = new SqlWhere()
  addOrganizationScope(milestoneWhere, scope, 'p.organization_id')
  const period = periodParams(milestoneWhere, range)
  const asOf = milestoneWhere.param(range.asOf)
  const overdue = milestoneWhere.param(OVERDUE_STATUSES)
  const [organizations, projects, milestones] = await Promise.all([
    scopeOrganizations(db, scope),
    db.query<{ organization_id: string; status: string; total: number }>(
      `SELECT p.organization_id, p.status, count(*)::int AS total
       FROM projects p ${projectWhere.toSql()}
       GROUP BY p.organization_id, p.status`,
      projectWhere.params,
    ),
    db.query<{ organization_id: string; total: number; completed: number; overdue: number; completed_in_period: number }>(
      `SELECT p.organization_id, count(*)::int AS total,
              count(*) FILTER (WHERE m.status = 'COMPLETED')::int AS completed,
              count(*) FILTER (WHERE m.due_at < ${asOf}::timestamptz AND m.status = ANY(${overdue}::text[]))::int AS overdue,
              count(*) FILTER (WHERE m.status = 'COMPLETED' AND ${inPeriod('m.completed_at', period)})::int AS completed_in_period
       FROM project_milestones m JOIN projects p ON p.id = m.project_id
       ${milestoneWhere.toSql()}
       GROUP BY p.organization_id`,
      milestoneWhere.params,
    ),
  ])
  const statusBy = new Map<string, Record<ProjectStatus, number>>()
  for (const row of projects.rows) {
    const counts = statusBy.get(row.organization_id) ?? zeroCounts(PROJECT_STATUSES)
    if (isKey(PROJECT_STATUSES, row.status)) counts[row.status] += row.total
    statusBy.set(row.organization_id, counts)
  }
  const milestonesBy = new Map(milestones.rows.map((row) => [row.organization_id, row]))
  return organizations.map((organization) => {
    const status = statusBy.get(organization.id) ?? zeroCounts(PROJECT_STATUSES)
    const milestone = milestonesBy.get(organization.id)
    return {
      organization: organization.name,
      slug: organization.slug,
      totalProjects: PROJECT_STATUSES.reduce((sum, key) => sum + status[key], 0),
      planned: status.PLANNED,
      active: status.ACTIVE,
      onHold: status.ON_HOLD,
      completed: status.COMPLETED,
      cancelled: status.CANCELLED,
      milestones: milestone?.total ?? 0,
      milestonesCompleted: milestone?.completed ?? 0,
      overdueMilestones: milestone?.overdue ?? 0,
      milestonesCompletedInPeriod: milestone?.completed_in_period ?? 0,
    }
  })
}

export async function getProjectAnalytics(db: Db, scope: AnalyticsScope, range: ResolvedRange): Promise<ProjectAnalytics> {
  const createdWhere = new SqlWhere()
  addOrganizationScope(createdWhere, scope, 'p.organization_id')
  const completedWhere = new SqlWhere()
  addOrganizationScope(completedWhere, scope, 'p.organization_id')
  completedWhere.add(`m.status = 'COMPLETED'`)
  const [summary, projectsCreated, milestonesCompleted, byOrganization] = await Promise.all([
    projectSummary(db, scope, range),
    countSeries(db, { from: 'FROM projects p', column: 'p.created_at', where: createdWhere, range }),
    countSeries(db, {
      from: 'FROM project_milestones m JOIN projects p ON p.id = m.project_id',
      column: 'm.completed_at',
      where: completedWhere,
      range,
    }),
    projectsByOrganization(db, scope, range),
  ])
  return { ...summary, series: buildSeries(range, { projectsCreated, milestonesCompleted }), byOrganization }
}
