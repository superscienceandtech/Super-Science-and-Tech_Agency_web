import { z } from 'zod'
import { recordStaffAudit, type StaffActor } from '../audit/staffAudit.ts'
import type { StaffGrants } from '../auth/authorizationRepository.ts'
import type { Pool } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import { getOrganizationTimezone } from '../repositories/organizationRepository.ts'
import { DEFAULT_TIMEZONE } from '../time/timezone.ts'
import { forbiddenError, notFoundError, validationError } from '../validation/errors.ts'
import { DATE_PRESETS, resolveRange, type DatePreset } from './dateRange.ts'
import type { ReportDocument } from './exportDocument.ts'
import { canReadReport } from './reports.ts'
import { nextSlotAfter, SCHEDULE_FREQUENCIES, type ScheduleFrequency } from './reportSchedule.ts'
import { staffAnalyticsScope } from './scope.ts'
import { REPORT_KEYS, type ReportKey } from './validation.ts'

export const MAX_SAVED_REPORTS = 50
export const MAX_SCHEDULES = 10
export const RUNS_KEPT = 12

/** A saved report is a report key, a range rule, and a scope. Nothing else is accepted. */
export const savedReportInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    reportKey: z.enum(REPORT_KEYS),
    preset: z.enum(DATE_PRESETS),
    from: z.string().max(10).optional(),
    to: z.string().max(10).optional(),
    organizationId: z.union([z.literal('unassigned'), z.uuid()]).optional(),
  })
  .strict()

export const scheduleInputSchema = z.object({ frequency: z.enum(SCHEDULE_FREQUENCIES), enabled: z.boolean() }).strict()

export type SavedReportInput = z.infer<typeof savedReportInputSchema>
type ScopeKind = 'ALL' | 'ORGANIZATION' | 'UNASSIGNED'

export type SavedReportView = {
  id: string
  name: string
  reportKey: ReportKey
  range: { preset: DatePreset; from: string | null; to: string | null }
  scope: { kind: ScopeKind; organizationId: string | null; organization: { name: string; slug: string } | null }
  /** False when the owner no longer holds the permissions this report needs. */
  readable: boolean
  schedule: { frequency: ScheduleFrequency; enabled: boolean; nextRunAt: string; lastRunAt: string | null } | null
  createdAt: string
  updatedAt: string
}

export type ReportRunView = {
  id: string
  status: 'SUCCEEDED' | 'SKIPPED' | 'FAILED'
  reason: string | null
  scheduledFor: string
  generatedAt: string
  range: { from: string; to: string; timezone: string } | null
  rowCount: number | null
  truncated: boolean | null
}

type SavedRow = {
  id: string
  name: string
  report_key: ReportKey
  range_preset: DatePreset
  range_from: string | null
  range_to: string | null
  scope_kind: ScopeKind
  organization_id: string | null
  organization_name: string | null
  organization_slug: string | null
  frequency: ScheduleFrequency | null
  enabled: boolean | null
  next_run_at: Date | null
  last_run_at: Date | null
  created_at: Date
  updated_at: Date
}

const SAVED_SELECT = `
  SELECT r.id, r.name, r.report_key, r.range_preset,
         to_char(r.range_from, 'YYYY-MM-DD') AS range_from, to_char(r.range_to, 'YYYY-MM-DD') AS range_to,
         r.scope_kind, r.organization_id, o.name AS organization_name, o.slug AS organization_slug,
         s.frequency, s.enabled, s.next_run_at, s.last_run_at, r.created_at, r.updated_at
  FROM analytics_saved_reports r
  LEFT JOIN organizations o ON o.id = r.organization_id
  LEFT JOIN analytics_report_schedules s ON s.saved_report_id = r.id`

function toView(row: SavedRow, grants: StaffGrants): SavedReportView {
  return {
    id: row.id,
    name: row.name,
    reportKey: row.report_key,
    range: { preset: row.range_preset, from: row.range_from, to: row.range_to },
    scope: {
      kind: row.scope_kind,
      organizationId: row.organization_id,
      organization: row.organization_name && row.organization_slug ? { name: row.organization_name, slug: row.organization_slug } : null,
    },
    readable: canReadReport(grants, row.report_key),
    schedule:
      row.frequency && row.next_run_at
        ? {
            frequency: row.frequency,
            enabled: Boolean(row.enabled),
            nextRunAt: row.next_run_at.toISOString(),
            lastRunAt: row.last_run_at?.toISOString() ?? null,
          }
        : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }
}

/** Reports scoped to an organization the owner can no longer access are hidden, not shown with zeros. */
function accessible(row: Pick<SavedRow, 'organization_id'>, organizationIds: string[]): boolean {
  return row.organization_id === null || organizationIds.includes(row.organization_id)
}

export async function listSavedReports(pool: Pool, owner: string, grants: StaffGrants, organizationIds: string[]) {
  const result = await pool.query<SavedRow>(
    `${SAVED_SELECT} WHERE r.owner_staff_user_id = $1 ORDER BY lower(r.name), r.id`,
    [owner],
  )
  return result.rows.filter((row) => accessible(row, organizationIds)).map((row) => toView(row, grants))
}

async function ownedReport(pool: Pool, owner: string, id: string, organizationIds: string[]): Promise<SavedRow> {
  if (!z.uuid().safeParse(id).success) throw notFoundError('Saved report not found.')
  const result = await pool.query<SavedRow>(`${SAVED_SELECT} WHERE r.id = $1 AND r.owner_staff_user_id = $2`, [id, owner])
  const row = result.rows[0]
  if (!row || !accessible(row, organizationIds)) throw notFoundError('Saved report not found.')
  return row
}

export async function createSavedReport(
  pool: Pool,
  input: SavedReportInput,
  context: { owner: string; grants: StaffGrants; organizationIds: string[] },
): Promise<SavedReportView> {
  if (!canReadReport(context.grants, input.reportKey)) throw forbiddenError()
  const scope = staffAnalyticsScope(context.organizationIds, input.organizationId)
  const timezone =
    scope.filter && scope.filter !== 'unassigned'
      ? ((await getOrganizationTimezone(pool, scope.filter)) ?? DEFAULT_TIMEZONE)
      : DEFAULT_TIMEZONE
  // Validates the rule exactly as a report request would, so a saved report can always be opened.
  const range = resolveRange({ preset: input.preset, from: input.from, to: input.to }, new Date(), timezone)
  const kind: ScopeKind = !scope.filter ? 'ALL' : scope.filter === 'unassigned' ? 'UNASSIGNED' : 'ORGANIZATION'
  const count = await pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM analytics_saved_reports WHERE owner_staff_user_id = $1',
    [context.owner],
  )
  if ((count.rows[0]?.count ?? 0) >= MAX_SAVED_REPORTS) {
    throw validationError(`You can keep at most ${MAX_SAVED_REPORTS} saved reports. Delete one first.`)
  }
  try {
    const inserted = await pool.query<{ id: string }>(
      `INSERT INTO analytics_saved_reports
         (owner_staff_user_id, name, report_key, range_preset, range_from, range_to, scope_kind, organization_id)
       VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8::uuid)
       RETURNING id`,
      [
        context.owner,
        input.name,
        input.reportKey,
        range.preset,
        range.preset === 'CUSTOM' ? range.from : null,
        range.preset === 'CUSTOM' ? range.to : null,
        kind,
        kind === 'ORGANIZATION' ? scope.filter : null,
      ],
    )
    return toView(await ownedReport(pool, context.owner, inserted.rows[0].id, context.organizationIds), context.grants)
  } catch (error) {
    if ((error as { code?: string }).code === '23505') throw validationError('You already have a saved report with this name.')
    throw error
  }
}

export async function deleteSavedReport(pool: Pool, owner: string, id: string, organizationIds: string[]) {
  await ownedReport(pool, owner, id, organizationIds)
  await pool.query('DELETE FROM analytics_saved_reports WHERE id = $1 AND owner_staff_user_id = $2', [id, owner])
}

export async function scheduleTimezone(pool: Pool, row: Pick<SavedRow, 'organization_id'>): Promise<string> {
  return row.organization_id ? ((await getOrganizationTimezone(pool, row.organization_id)) ?? DEFAULT_TIMEZONE) : DEFAULT_TIMEZONE
}

export async function saveSchedule(
  pool: Pool,
  id: string,
  input: z.infer<typeof scheduleInputSchema>,
  context: { actor: StaffActor; grants: StaffGrants; organizationIds: string[] },
): Promise<SavedReportView> {
  const owner = context.actor.staffUserId
  const report = await ownedReport(pool, owner, id, context.organizationIds)
  if (!canReadReport(context.grants, report.report_key)) throw forbiddenError()
  if (report.range_preset === 'CUSTOM') {
    throw validationError('A fixed custom range cannot be scheduled. Use a rolling preset such as LAST_30_DAYS.')
  }
  const timezone = await scheduleTimezone(pool, report)
  await withTransaction(pool, async (client) => {
    // Serializes schedule changes per owner so the cap cannot be raced.
    await client.query('SELECT id FROM staff_users WHERE id = $1 FOR UPDATE', [owner])
    const others = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM analytics_report_schedules
       WHERE owner_staff_user_id = $1 AND saved_report_id <> $2`,
      [owner, id],
    )
    if ((others.rows[0]?.count ?? 0) >= MAX_SCHEDULES) {
      throw validationError(`You can keep at most ${MAX_SCHEDULES} scheduled reports.`)
    }
    await client.query(
      `INSERT INTO analytics_report_schedules (saved_report_id, owner_staff_user_id, frequency, enabled, next_run_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (saved_report_id) DO UPDATE
         SET frequency = EXCLUDED.frequency, enabled = EXCLUDED.enabled, next_run_at = EXCLUDED.next_run_at`,
      [id, owner, input.frequency, input.enabled, nextSlotAfter(input.frequency, new Date(), timezone)],
    )
    await recordStaffAudit(client, context.actor, {
      action: 'ANALYTICS_REPORT_SCHEDULE_UPDATED',
      resourceType: 'analytics_saved_report',
      resourceId: id,
      organizationId: report.organization_id,
      metadata: { report: report.report_key, frequency: input.frequency, enabled: input.enabled, scope: report.scope_kind },
    })
  })
  return toView(await ownedReport(pool, owner, id, context.organizationIds), context.grants)
}

export async function deleteSchedule(pool: Pool, id: string, context: { actor: StaffActor; organizationIds: string[] }) {
  const owner = context.actor.staffUserId
  const report = await ownedReport(pool, owner, id, context.organizationIds)
  await withTransaction(pool, async (client) => {
    const deleted = await client.query('DELETE FROM analytics_report_schedules WHERE saved_report_id = $1 AND owner_staff_user_id = $2', [
      id,
      owner,
    ])
    if (deleted.rowCount === 0) throw notFoundError('This report has no schedule.')
    await recordStaffAudit(client, context.actor, {
      action: 'ANALYTICS_REPORT_SCHEDULE_DELETED',
      resourceType: 'analytics_saved_report',
      resourceId: id,
      organizationId: report.organization_id,
      metadata: { report: report.report_key },
    })
  })
}

type RunRow = {
  id: string
  status: ReportRunView['status']
  reason: string | null
  scheduled_for: Date
  generated_at: Date
  range_from: string | null
  range_to: string | null
  timezone: string | null
  row_count: number | null
  truncated: boolean | null
}

export async function listRuns(pool: Pool, owner: string, id: string, organizationIds: string[]): Promise<ReportRunView[]> {
  await ownedReport(pool, owner, id, organizationIds)
  const result = await pool.query<RunRow>(
    `SELECT run.id, run.status, run.reason, run.scheduled_for, run.generated_at,
            to_char(run.range_from, 'YYYY-MM-DD') AS range_from, to_char(run.range_to, 'YYYY-MM-DD') AS range_to,
            run.timezone, run.row_count, run.truncated
     FROM analytics_report_runs run
     JOIN analytics_report_schedules s ON s.id = run.schedule_id
     WHERE s.saved_report_id = $1 AND run.owner_staff_user_id = $2
     ORDER BY run.generated_at DESC, run.id
     LIMIT ${RUNS_KEPT}`,
    [id, owner],
  )
  return result.rows.map((row) => ({
    id: row.id,
    status: row.status,
    reason: row.reason,
    scheduledFor: row.scheduled_for.toISOString(),
    generatedAt: row.generated_at.toISOString(),
    range: row.range_from && row.range_to && row.timezone ? { from: row.range_from, to: row.range_to, timezone: row.timezone } : null,
    rowCount: row.row_count,
    truncated: row.truncated,
  }))
}

/**
 * A stored run is released only to its owner, only while they still hold the report permissions, and only
 * while every organization the stored figures cover is still in their ACTIVE memberships.
 */
export async function runForDownload(
  pool: Pool,
  id: string,
  context: { owner: string; grants: StaffGrants; organizationIds: string[] },
): Promise<{ document: ReportDocument; scopeKind: string; organizationId: string | null }> {
  if (!z.uuid().safeParse(id).success) throw notFoundError('Report run not found.')
  const result = await pool.query<{
    report_key: ReportKey
    status: string
    scope_kind: string | null
    scope_organization_ids: string[]
    report: ReportDocument | null
  }>(
    `SELECT report_key, status, scope_kind, scope_organization_ids, report
     FROM analytics_report_runs WHERE id = $1 AND owner_staff_user_id = $2`,
    [id, context.owner],
  )
  const row = result.rows[0]
  if (!row || row.status !== 'SUCCEEDED' || !row.report) throw notFoundError('Report run not found.')
  if (!row.scope_organization_ids.every((organizationId) => context.organizationIds.includes(organizationId))) {
    throw notFoundError('Report run not found.')
  }
  if (!canReadReport(context.grants, row.report_key)) throw forbiddenError()
  const organizationId = row.scope_kind === 'ORGANIZATION' ? (row.scope_organization_ids[0] ?? null) : null
  return { document: row.report, scopeKind: row.scope_kind ?? 'ALL', organizationId }
}
