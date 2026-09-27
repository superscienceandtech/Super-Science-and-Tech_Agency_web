import { DEFAULT_TIMEZONE, localDay, zonedMidnight } from '../time/timezone.ts'
import { validationError } from '../validation/errors.ts'

/**
 * Analytics periods are whole calendar days in one IANA timezone: the organization's timezone when a
 * single organization is in scope, otherwise UTC. Every organization defaults to UTC.
 * The server resolves every preset; the browser never supplies computed boundaries.
 */
export const DATE_PRESETS = [
  'TODAY',
  'LAST_7_DAYS',
  'LAST_30_DAYS',
  'LAST_90_DAYS',
  'THIS_MONTH',
  'LAST_MONTH',
  'THIS_QUARTER',
  'THIS_YEAR',
  'CUSTOM',
] as const
export type DatePreset = (typeof DATE_PRESETS)[number]

export const DEFAULT_PRESET: DatePreset = 'LAST_30_DAYS'
/** One leap year. Longer spans are refused so no query scans unbounded history. */
export const MAX_RANGE_DAYS = 366
export const EARLIEST_DATE = '2000-01-01'

export type Bucket = 'day' | 'week' | 'month'

export type ResolvedRange = {
  preset: DatePreset
  /** First day, inclusive (YYYY-MM-DD, local to `timezone`). */
  from: string
  /** Last day, inclusive (YYYY-MM-DD, local to `timezone`). */
  to: string
  days: number
  bucket: Bucket
  /** Inclusive lower bound as an ISO timestamp: local midnight at the start of `from`. */
  start: string
  /** Exclusive upper bound: local midnight after `to`. */
  end: string
  /** Evaluation time for "as of now" figures such as overdue milestones. */
  asOf: string
  /** IANA timezone the calendar days are resolved in. */
  timezone: string
}

export type RangeView = Pick<ResolvedRange, 'preset' | 'from' | 'to' | 'days' | 'bucket' | 'asOf' | 'timezone'>

const DAY_MS = 86_400_000
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function utcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

export function formatDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Parses YYYY-MM-DD and rejects impossible dates such as 2026-02-30. */
export function parseDay(value: string): Date | null {
  if (!DAY_PATTERN.test(value)) return null
  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || formatDay(date) !== value) return null
  return date
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS)
}

function presetBounds(preset: Exclude<DatePreset, 'CUSTOM'>, today: Date): [Date, Date] {
  const year = today.getUTCFullYear()
  const month = today.getUTCMonth()
  switch (preset) {
    case 'TODAY':
      return [today, today]
    case 'LAST_7_DAYS':
      return [addDays(today, -6), today]
    case 'LAST_30_DAYS':
      return [addDays(today, -29), today]
    case 'LAST_90_DAYS':
      return [addDays(today, -89), today]
    case 'THIS_MONTH':
      return [new Date(Date.UTC(year, month, 1)), today]
    case 'LAST_MONTH':
      return [new Date(Date.UTC(year, month - 1, 1)), new Date(Date.UTC(year, month, 0))]
    case 'THIS_QUARTER':
      return [new Date(Date.UTC(year, month - (month % 3), 1)), today]
    case 'THIS_YEAR':
      return [new Date(Date.UTC(year, 0, 1)), today]
  }
}

export function bucketFor(days: number): Bucket {
  if (days <= 31) return 'day'
  if (days <= 92) return 'week'
  return 'month'
}

export function resolveRange(
  input: { preset?: DatePreset; from?: string; to?: string },
  now: Date = new Date(),
  timezone: string = DEFAULT_TIMEZONE,
): ResolvedRange {
  const preset = input.preset ?? DEFAULT_PRESET
  const today = timezone === DEFAULT_TIMEZONE ? utcDay(now) : (parseDay(localDay(now, timezone)) as Date)
  let first: Date
  let last: Date
  if (preset === 'CUSTOM') {
    if (!input.from || !input.to) throw validationError('A custom range needs both from and to.')
    const from = parseDay(input.from)
    const to = parseDay(input.to)
    if (!from || !to) throw validationError('from and to must be real calendar dates (YYYY-MM-DD).')
    if (from.getTime() > to.getTime()) throw validationError('from must not be after to.')
    if (input.from < EARLIEST_DATE) throw validationError(`from must not be before ${EARLIEST_DATE}.`)
    if (to.getTime() > today.getTime()) throw validationError('to must not be in the future.')
    first = from
    last = to
  } else {
    if (input.from !== undefined || input.to !== undefined) {
      throw validationError('from and to are only accepted with preset=CUSTOM.')
    }
    ;[first, last] = presetBounds(preset, today)
  }
  const days = Math.round((last.getTime() - first.getTime()) / DAY_MS) + 1
  if (days > MAX_RANGE_DAYS) throw validationError(`The range cannot exceed ${MAX_RANGE_DAYS} days.`)
  const afterLast = formatDay(addDays(last, 1))
  return {
    preset,
    from: formatDay(first),
    to: formatDay(last),
    days,
    bucket: bucketFor(days),
    start: zonedMidnight(formatDay(first), timezone).toISOString(),
    end: zonedMidnight(afterLast, timezone).toISOString(),
    asOf: now.toISOString(),
    timezone,
  }
}

export function rangeView(range: ResolvedRange): RangeView {
  return {
    preset: range.preset,
    from: range.from,
    to: range.to,
    days: range.days,
    bucket: range.bucket,
    asOf: range.asOf,
    timezone: range.timezone,
  }
}

/**
 * Bucket start days covering the range, matching PostgreSQL date_trunc on local timestamps in the
 * range's timezone (weeks start on Monday). The first and last buckets may be partial.
 */
export function bucketStarts(range: Pick<ResolvedRange, 'from' | 'to' | 'bucket'>): string[] {
  const first = parseDay(range.from)
  const last = parseDay(range.to)
  if (!first || !last) return []
  let cursor: Date
  if (range.bucket === 'day') cursor = first
  else if (range.bucket === 'week') cursor = addDays(first, -((first.getUTCDay() + 6) % 7))
  else cursor = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1))
  const starts: string[] = []
  while (cursor.getTime() <= last.getTime()) {
    starts.push(formatDay(cursor))
    if (range.bucket === 'day') cursor = addDays(cursor, 1)
    else if (range.bucket === 'week') cursor = addDays(cursor, 7)
    else cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))
  }
  return starts
}
