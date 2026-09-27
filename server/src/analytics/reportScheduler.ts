import { loadStaffGrants } from '../auth/authorizationRepository.ts'
import { loadStaffOrganizationIds } from '../auth/crmScope.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import { log } from '../logging/logger.ts'
import { getOrganizationTimezone } from '../repositories/organizationRepository.ts'
import { DEFAULT_TIMEZONE } from '../time/timezone.ts'
import { rangeView, resolveRange, type DatePreset } from './dateRange.ts'
import type { ReportDocument } from './exportDocument.ts'
import { buildReport, canReadReport } from './reports.ts'
import { latestSlotAtOrBefore, nextSlotAfter, type ScheduleFrequency } from './reportSchedule.ts'
import { RUNS_KEPT } from './savedReports.ts'
import { describeScope, type AnalyticsScope } from './scope.ts'
import type { ReportKey } from './validation.ts'

export type RunStatus = 'SUCCEEDED' | 'SKIPPED' | 'FAILED'
export type RunReason = 'OWNER_DISABLED' | 'PERMISSION_REVOKED' | 'ORGANIZATION_UNAVAILABLE' | 'CUSTOM_RANGE' | 'ERROR'
export type RunOutcome = { scheduleId: string; status: RunStatus; reason: RunReason | null }

type DueRow = {
  schedule_id: string
  saved_report_id: string
  owner_staff_user_id: string
  owner_status: string
  frequency: ScheduleFrequency
  report_key: ReportKey
  range_preset: DatePreset
  scope_kind: 'ALL' | 'ORGANIZATION' | 'UNASSIGNED'
  organization_id: string | null
}

/** Claims one due schedule. SKIP LOCKED lets several runner processes share the queue without double runs. */
async function claimDue(client: PoolClient, now: Date): Promise<DueRow | undefined> {
  const result = await client.query<DueRow>(
    `SELECT s.id AS schedule_id, s.saved_report_id, s.owner_staff_user_id, su.status AS owner_status, s.frequency,
            r.report_key, r.range_preset, r.scope_kind, r.organization_id
     FROM analytics_report_schedules s
     JOIN analytics_saved_reports r ON r.id = s.saved_report_id
     JOIN staff_users su ON su.id = s.owner_staff_user_id
     WHERE s.enabled AND s.next_run_at <= $1
     ORDER BY s.next_run_at, s.id
     LIMIT 1
     FOR UPDATE OF s SKIP LOCKED`,
    [now],
  )
  return result.rows[0]
}

type RunRecord = {
  status: RunStatus
  reason: RunReason | null
  scopeOrganizationIds: string[]
  document: ReportDocument | null
}

/** Authorization is re-checked for the owner at run time; a schedule never outlives the owner's access. */
async function produce(pool: Pool, due: DueRow, slot: Date, now: Date, timezone: string): Promise<RunRecord> {
  const skipped = (reason: RunReason): RunRecord => ({ status: 'SKIPPED', reason, scopeOrganizationIds: [], document: null })
  if (due.owner_status !== 'ACTIVE') return skipped('OWNER_DISABLED')
  if (due.range_preset === 'CUSTOM') return skipped('CUSTOM_RANGE')
  const grants = await loadStaffGrants(pool, due.owner_staff_user_id)
  if (!canReadReport(grants, due.report_key)) return skipped('PERMISSION_REVOKED')
  const memberships = await loadStaffOrganizationIds(pool, due.owner_staff_user_id)
  if (due.scope_kind === 'ORGANIZATION' && (!due.organization_id || !memberships.includes(due.organization_id))) {
    return skipped('ORGANIZATION_UNAVAILABLE')
  }
  const filter = due.scope_kind === 'ORGANIZATION' ? (due.organization_id as string) : due.scope_kind === 'UNASSIGNED' ? 'unassigned' : undefined
  const scope: AnalyticsScope = { organizationIds: memberships, filter }
  // Calendar days are those completed before the slot; "now" figures (open counts, overdue) are as of generation.
  const range = { ...resolveRange({ preset: due.range_preset }, new Date(slot.getTime() - 1), timezone), asOf: now.toISOString() }
  try {
    const report = await buildReport(pool, due.report_key, { scope, range, grants })
    return {
      status: 'SUCCEEDED',
      reason: null,
      scopeOrganizationIds: filter === undefined ? memberships : filter === 'unassigned' ? [] : [filter],
      document: {
        key: report.key,
        title: report.title,
        columns: report.columns,
        rows: report.rows,
        truncated: report.truncated,
        range: rangeView(range),
        scope: await describeScope(pool, scope),
        generatedAt: now.toISOString(),
      },
    }
  } catch (error) {
    log('error', 'SCHEDULED_REPORT_FAILED', { scheduleId: due.schedule_id, error: error instanceof Error ? error.message : 'unknown' })
    return { status: 'FAILED', reason: 'ERROR', scopeOrganizationIds: [], document: null }
  }
}

/** `outcome` is null when the slot already had a run; `claimed` is false when nothing was due. */
async function processOne(pool: Pool, now: Date): Promise<{ claimed: boolean; outcome: RunOutcome | null }> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const due = await claimDue(client, now)
    if (!due) {
      await client.query('COMMIT')
      return { claimed: false, outcome: null }
    }
    const timezone = due.organization_id
      ? ((await getOrganizationTimezone(client, due.organization_id)) ?? DEFAULT_TIMEZONE)
      : DEFAULT_TIMEZONE
    // Missed slots are not back-filled: the run covers the latest slot, and the next one is in the future.
    const slot = latestSlotAtOrBefore(due.frequency, now, timezone)
    const record = await produce(pool, due, slot, now, timezone)
    const document = record.document
    const inserted = await client.query(
      `INSERT INTO analytics_report_runs
         (schedule_id, owner_staff_user_id, report_key, scheduled_for, status, reason, scope_kind, scope_organization_ids,
          range_from, range_to, timezone, row_count, truncated, report)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::uuid[], $9::date, $10::date, $11, $12, $13, $14::jsonb)
       ON CONFLICT (schedule_id, scheduled_for) DO NOTHING`,
      [
        due.schedule_id,
        due.owner_staff_user_id,
        due.report_key,
        slot,
        record.status,
        record.reason,
        document ? due.scope_kind : null,
        record.scopeOrganizationIds,
        document?.range.from ?? null,
        document?.range.to ?? null,
        document?.range.timezone ?? null,
        document ? document.rows.length : null,
        document ? document.truncated : null,
        document ? JSON.stringify(document) : null,
      ],
    )
    await client.query('UPDATE analytics_report_schedules SET next_run_at = $2, last_run_at = $3 WHERE id = $1', [
      due.schedule_id,
      nextSlotAfter(due.frequency, now, timezone),
      now,
    ])
    await client.query(
      `DELETE FROM analytics_report_runs
       WHERE schedule_id = $1
         AND id NOT IN (
           SELECT id FROM analytics_report_runs WHERE schedule_id = $1 ORDER BY generated_at DESC, id LIMIT ${RUNS_KEPT}
         )`,
      [due.schedule_id],
    )
    await client.query('COMMIT')
    if ((inserted.rowCount ?? 0) === 0) return { claimed: true, outcome: null }
    return { claimed: true, outcome: { scheduleId: due.schedule_id, status: record.status, reason: record.reason } }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

/** Runs every schedule due at `now`, up to `limit`. Invoked by an external scheduler, never by the API process. */
export async function runDueSchedules(pool: Pool, options: { now?: Date; limit?: number } = {}): Promise<RunOutcome[]> {
  const now = options.now ?? new Date()
  const limit = options.limit ?? 100
  const outcomes: RunOutcome[] = []
  for (let claimed = 0; claimed < limit; claimed += 1) {
    const result = await processOne(pool, now)
    if (!result.claimed) break
    if (result.outcome) outcomes.push(result.outcome)
  }
  return outcomes
}
