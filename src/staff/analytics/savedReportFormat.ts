import { formatUtcDay, PRESET_LABELS } from '../../lib/analyticsFormat.ts'
import type { ReportKey, ReportRun, SavedReport, ScheduleFrequency } from './types.ts'

export const REPORT_TITLES: Record<ReportKey, string> = {
  organizations: 'Organization summary',
  crm: 'CRM report',
  projects: 'Project report',
  support: 'Support report',
  commercial: 'Commercial report',
}

export const FREQUENCY_LABELS: Record<ScheduleFrequency, string> = {
  DAILY: 'Daily (each midnight)',
  WEEKLY: 'Weekly (Mondays)',
  MONTHLY: 'Monthly (the 1st)',
}

const RUN_REASONS: Record<string, string> = {
  OWNER_DISABLED: 'Skipped: your staff account was disabled.',
  PERMISSION_REVOKED: 'Skipped: your role no longer includes this report.',
  ORGANIZATION_UNAVAILABLE: 'Skipped: you no longer have access to the organization.',
  CUSTOM_RANGE: 'Skipped: fixed custom ranges cannot be scheduled.',
  ERROR: 'Failed: the report could not be generated.',
}

const timeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })

export function formatUtcTime(value: string): string {
  return `${timeFormat.format(new Date(value))} UTC`
}

export function savedRangeText(range: SavedReport['range']): string {
  if (range.preset === 'CUSTOM' && range.from && range.to) return `${formatUtcDay(range.from)} to ${formatUtcDay(range.to)}`
  return PRESET_LABELS[range.preset]
}

export function savedScopeText(scope: SavedReport['scope']): string {
  if (scope.kind === 'UNASSIGNED') return 'Unassigned intake'
  if (scope.kind === 'ORGANIZATION') return scope.organization?.name ?? 'One organization'
  return 'All your organizations'
}

export function scheduleText(schedule: SavedReport['schedule']): string {
  if (!schedule) return 'Not scheduled'
  if (!schedule.enabled) return `${FREQUENCY_LABELS[schedule.frequency]}, paused`
  return `${FREQUENCY_LABELS[schedule.frequency]}, next run due ${formatUtcTime(schedule.nextRunAt)}`
}

/** Delivery does not exist: a successful run is stored for download, and the text says so. */
export function runText(run: ReportRun): string {
  if (run.status !== 'SUCCEEDED') return RUN_REASONS[run.reason ?? ''] ?? 'Not generated.'
  const range = run.range ? `${formatUtcDay(run.range.from)} to ${formatUtcDay(run.range.to)} (${run.range.timezone})` : ''
  const rows = run.rowCount === null ? '' : `, ${run.rowCount} ${run.rowCount === 1 ? 'row' : 'rows'}${run.truncated ? ' (truncated)' : ''}`
  return `Generated for ${range}${rows}. Stored for download; not sent anywhere.`
}
