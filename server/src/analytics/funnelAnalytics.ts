import { LEAD_STATUSES, type LeadStatus } from '../domain/types.ts'
import { SqlWhere } from '../repositories/crmQuery.ts'
import type { ResolvedRange } from './dateRange.ts'
import { addCrmScope, type AnalyticsScope } from './scope.ts'
import { inPeriod, isKey, periodParams, rate, zeroCounts, type Db, type Rate } from './sql.ts'

/**
 * Stage-to-stage analytics from lead_status_history. Only recorded changes are counted: leads created
 * before history tracking began have no rows and are reported as untracked, never estimated.
 */

/** Leaving these stages is unusual, so "time in stage so far" is not meaningful for them. */
const TERMINAL: readonly LeadStatus[] = ['WON', 'LOST']

export type StageStat = {
  stage: LeadStatus
  /** History rows moving a lead into this stage during the period (creation counts as entering its first stage). */
  entered: number
  /** History rows moving a lead out of this stage during the period. */
  exited: number
  /** Stays that began in the period, followed to the lead's next recorded stage as of `asOf`. */
  cohort: { entries: number; movedOn: number; stillInStage: number; next: Record<LeadStatus, number> }
  /** Stays that ended in the period and whose start was recorded: next change minus entry. */
  completedStays: { count: number; averageSeconds: number | null; medianSeconds: number | null }
  /** Leads in this stage now whose entry was recorded: asOf minus entry. Not a final dwell time. Null for WON and LOST. */
  currentStays: { count: number; averageElapsedSeconds: number | null } | null
}

export type StageTransition = { from: LeadStatus; to: LeadStatus; count: number }

/** Of the stays that began in `from` during the period, the share whose next recorded stage is `to`. */
export type StageConversion = { from: LeadStatus; to: LeadStatus; rate: Rate }

export type StageHistoryAnalytics = {
  /** Earliest recorded change in scope; null when no history exists yet. */
  trackingSince: string | null
  /** Leads in scope with no recorded history (created before tracking began and unchanged since). */
  untrackedLeads: number
  recordedChangesInPeriod: number
  stages: StageStat[]
  transitions: StageTransition[]
  conversions: StageConversion[]
}

function scopedHistory(scope: AnalyticsScope) {
  const where = new SqlWhere()
  addCrmScope(where, scope, 'l.organization_id')
  return where
}

const toNumber = (value: string | null) => (value === null ? null : Number(value))

/** Every recorded stay: entry time, and the next recorded change (null while the lead is still in the stage). */
function staysQuery(scope: AnalyticsScope, range: ResolvedRange) {
  const where = scopedHistory(scope)
  const cte = `WITH stays AS (
      SELECT h.to_status AS stage, l.status AS lead_status, h.changed_at AS entered_at,
             lead(h.changed_at) OVER w AS left_at,
             lead(h.to_status) OVER w AS next_stage
      FROM lead_status_history h
      JOIN leads l ON l.id = h.lead_id
      ${where.toSql()}
      WINDOW w AS (PARTITION BY h.lead_id ORDER BY h.changed_at, h.id)
    )`
  return { cte, where, period: periodParams(where, range) }
}

export async function getStageHistory(db: Db, scope: AnalyticsScope, range: ResolvedRange): Promise<StageHistoryAnalytics> {
  const changesWhere = scopedHistory(scope)
  changesWhere.add(inPeriod('h.changed_at', periodParams(changesWhere, range)))

  const cohortQuery = staysQuery(scope, range)
  const dwellQuery = staysQuery(scope, range)
  const asOf = `${dwellQuery.where.param(range.asOf)}::timestamptz`
  const ended = inPeriod('left_at', dwellQuery.period)
  const current = `left_at IS NULL AND lead_status = stage AND entered_at <= ${asOf}`
  const seconds = 'extract(epoch FROM (left_at - entered_at))'

  const untrackedWhere = new SqlWhere()
  addCrmScope(untrackedWhere, scope, 'l.organization_id')
  untrackedWhere.add('NOT EXISTS (SELECT 1 FROM lead_status_history h WHERE h.lead_id = l.id)')
  const sinceWhere = scopedHistory(scope)

  const [changes, cohort, dwell, untracked, since] = await Promise.all([
    db.query<{ from_status: string | null; to_status: string; total: number }>(
      `SELECT h.from_status, h.to_status, count(*)::int AS total
       FROM lead_status_history h JOIN leads l ON l.id = h.lead_id
       ${changesWhere.toSql()}
       GROUP BY h.from_status, h.to_status`,
      changesWhere.params,
    ),
    db.query<{ stage: string; next_stage: string | null; total: number }>(
      `${cohortQuery.cte}
       SELECT stage, next_stage, count(*)::int AS total
       FROM stays
       WHERE ${inPeriod('entered_at', cohortQuery.period)}
       GROUP BY stage, next_stage`,
      cohortQuery.where.params,
    ),
    db.query<{ stage: string; completed: number; average: string | null; median: string | null; current: number; elapsed: string | null }>(
      `${dwellQuery.cte}
       SELECT stage,
              count(*) FILTER (WHERE ${ended})::int AS completed,
              round(avg(${seconds}) FILTER (WHERE ${ended}))::text AS average,
              round((percentile_cont(0.5) WITHIN GROUP (ORDER BY ${seconds}) FILTER (WHERE ${ended}))::numeric)::text AS median,
              count(*) FILTER (WHERE ${current})::int AS current,
              round(avg(extract(epoch FROM (${asOf} - entered_at))) FILTER (WHERE ${current}))::text AS elapsed
       FROM stays
       GROUP BY stage`,
      dwellQuery.where.params,
    ),
    db.query<{ total: number }>(`SELECT count(*)::int AS total FROM leads l ${untrackedWhere.toSql()}`, untrackedWhere.params),
    db.query<{ since: Date | null }>(
      `SELECT min(h.changed_at) AS since FROM lead_status_history h JOIN leads l ON l.id = h.lead_id ${sinceWhere.toSql()}`,
      sinceWhere.params,
    ),
  ])

  const entered = zeroCounts(LEAD_STATUSES)
  const exited = zeroCounts(LEAD_STATUSES)
  const transitions: StageTransition[] = []
  let recordedChangesInPeriod = 0
  for (const row of changes.rows) {
    recordedChangesInPeriod += row.total
    if (isKey(LEAD_STATUSES, row.to_status)) entered[row.to_status] += row.total
    if (row.from_status && isKey(LEAD_STATUSES, row.from_status)) {
      exited[row.from_status] += row.total
      if (isKey(LEAD_STATUSES, row.to_status)) transitions.push({ from: row.from_status, to: row.to_status, count: row.total })
    }
  }
  const order = (status: LeadStatus) => LEAD_STATUSES.indexOf(status)
  transitions.sort((a, b) => order(a.from) - order(b.from) || order(a.to) - order(b.to))

  const cohorts = new Map<LeadStatus, StageStat['cohort']>(
    LEAD_STATUSES.map((stage) => [stage, { entries: 0, movedOn: 0, stillInStage: 0, next: zeroCounts(LEAD_STATUSES) }]),
  )
  for (const row of cohort.rows) {
    if (!isKey(LEAD_STATUSES, row.stage)) continue
    const bucket = cohorts.get(row.stage) as StageStat['cohort']
    bucket.entries += row.total
    if (row.next_stage && isKey(LEAD_STATUSES, row.next_stage)) {
      bucket.movedOn += row.total
      bucket.next[row.next_stage] += row.total
    } else {
      bucket.stillInStage += row.total
    }
  }

  const dwellByStage = new Map(dwell.rows.filter((row) => isKey(LEAD_STATUSES, row.stage)).map((row) => [row.stage as LeadStatus, row]))
  const stages: StageStat[] = LEAD_STATUSES.map((stage) => {
    const row = dwellByStage.get(stage)
    return {
      stage,
      entered: entered[stage],
      exited: exited[stage],
      cohort: cohorts.get(stage) as StageStat['cohort'],
      completedStays: {
        count: row?.completed ?? 0,
        averageSeconds: row ? toNumber(row.average) : null,
        medianSeconds: row ? toNumber(row.median) : null,
      },
      currentStays: TERMINAL.includes(stage)
        ? null
        : { count: row?.current ?? 0, averageElapsedSeconds: row ? toNumber(row.elapsed) : null },
    }
  })

  const conversions: StageConversion[] = []
  for (const stat of stages) {
    for (const to of LEAD_STATUSES) {
      if (stat.cohort.next[to] > 0) conversions.push({ from: stat.stage, to, rate: rate(stat.cohort.next[to], stat.cohort.entries) })
    }
  }

  const sinceValue = since.rows[0]?.since ?? null
  return {
    trackingSince: sinceValue ? new Date(sinceValue).toISOString() : null,
    untrackedLeads: untracked.rows[0]?.total ?? 0,
    recordedChangesInPeriod,
    stages,
    transitions,
    conversions,
  }
}
