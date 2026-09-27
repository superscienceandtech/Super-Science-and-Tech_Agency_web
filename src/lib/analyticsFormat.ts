/**
 * Display helpers shared by staff and portal analytics. Every figure comes from the API;
 * these functions only format it. Periods are resolved by the server: in the organization's
 * timezone when one organization is in scope, otherwise in UTC. The browser's timezone is never used.
 */
import { commercialStatusLabel, formatMoney } from './commercialFormat.ts'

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
export const MAX_RANGE_DAYS = 366

export const PRESET_LABELS: Record<DatePreset, string> = {
  TODAY: 'Today',
  LAST_7_DAYS: 'Last 7 days',
  LAST_30_DAYS: 'Last 30 days',
  LAST_90_DAYS: 'Last 90 days',
  THIS_MONTH: 'This month',
  LAST_MONTH: 'Last month',
  THIS_QUARTER: 'This quarter',
  THIS_YEAR: 'This year',
  CUSTOM: 'Custom range',
}

export type RangeSelection = { preset: DatePreset; from?: string; to?: string }

export type RangeView = {
  preset: DatePreset
  from: string
  to: string
  days: number
  bucket: 'day' | 'week' | 'month'
  asOf: string
  /** IANA timezone the server resolved the calendar days in. */
  timezone: string
}

export type Rate = { numerator: number; denominator: number; percent: number | null }
export type CurrencyAmount = { currency: string; amount: string; count: number }
export type SeriesPoint = { start: string } & Record<string, number | string>
export type Series = { bucket: RangeView['bucket']; points: SeriesPoint[] }

const DAY = /^\d{4}-\d{2}-\d{2}$/

function isPreset(value: string | null): value is DatePreset {
  return value !== null && (DATE_PRESETS as readonly string[]).includes(value)
}

/** Reads the range from the page URL. Unknown values fall back to the default; the server validates again. */
export function readRange(params: URLSearchParams): RangeSelection {
  const preset = params.get('preset')
  if (!isPreset(preset)) return { preset: DEFAULT_PRESET }
  if (preset !== 'CUSTOM') return { preset }
  return { preset, from: params.get('from') ?? '', to: params.get('to') ?? '' }
}

/** URL/API parameters for a range. `from` and `to` are only sent with CUSTOM. */
export function rangeParams(range: RangeSelection): Record<string, string | undefined> {
  if (range.preset !== 'CUSTOM') return { preset: range.preset }
  return { preset: 'CUSTOM', from: range.from || undefined, to: range.to || undefined }
}

function dayTime(value: string): number | null {
  if (!DAY.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date.getTime()
}

/**
 * Early feedback for the custom range form. The server applies the same rules in the organization's
 * timezone and is authoritative; `latestDay` only rules out dates that are in the future everywhere.
 */
export function customRangeProblem(from: string, to: string, latestDay: string): string | null {
  if (!from || !to) return 'Choose both a start and an end date.'
  const start = dayTime(from)
  const end = dayTime(to)
  if (start === null || end === null) return 'Enter real calendar dates.'
  if (start > end) return 'The start date must be on or before the end date.'
  if (from < '2000-01-01') return 'The start date cannot be before 1 Jan 2000.'
  if (to > latestDay) return 'The end date cannot be in the future.'
  if ((end - start) / 86_400_000 + 1 > MAX_RANGE_DAYS) return `A range can cover at most ${MAX_RANGE_DAYS} days.`
  return null
}

export function utcToday(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

/** The calendar day in the furthest-ahead timezone (UTC+14): no organization's "today" is later than this. */
export function latestCalendarDay(now = new Date()): string {
  return new Date(now.getTime() + 14 * 3_600_000).toISOString().slice(0, 10)
}

const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

export function formatUtcDay(value: string): string {
  const time = dayTime(value)
  return time === null ? value : dayFormat.format(new Date(time))
}

/** Calendar days are plain dates in the range's timezone; the label names that timezone. */
export function rangeLabel(range: Pick<RangeView, 'from' | 'to'> & { timezone?: string }): string {
  const zone = range.timezone ?? 'UTC'
  if (range.from === range.to) return `${formatUtcDay(range.from)} (${zone})`
  return `${formatUtcDay(range.from)} to ${formatUtcDay(range.to)} (${zone})`
}

const countFormat = new Intl.NumberFormat('en-GB')

export function formatCount(value: number): string {
  return countFormat.format(value)
}

export function countLabel(value: number, singular: string, plural = `${singular}s`): string {
  return `${formatCount(value)} ${value === 1 ? singular : plural}`
}

/** A rate with no denominator is undefined, not zero. */
export function formatRate(rate: Rate): string {
  return rate.percent === null ? 'Not applicable' : `${rate.percent.toFixed(1)}%`
}

/** "2 of 5 milestones completed", or `empty` when there is nothing to divide by. */
export function rateDetail(rate: Rate, of: string, empty: string): string {
  if (rate.denominator === 0) return empty
  return `${formatCount(rate.numerator)} of ${formatCount(rate.denominator)} ${of}`
}

/** Whole seconds as days, hours, and minutes. */
export function formatDuration(seconds: number | null, empty = 'No resolved tickets'): string {
  if (seconds === null) return empty
  if (seconds < 60) return 'Under 1 minute'
  const minutes = Math.round(seconds / 60)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const rest = minutes % 60
  const parts = [days ? `${days} d` : '', hours ? `${hours} h` : '', rest ? `${rest} min` : ''].filter(Boolean)
  return parts.join(' ')
}

export function formatAmounts(amounts: readonly CurrencyAmount[], empty = 'None'): string[] {
  if (amounts.length === 0) return [empty]
  return amounts.map((amount) => formatMoney(amount.amount, amount.currency))
}

export function statusLabel(key: string): string {
  return commercialStatusLabel(key)
}

/** Width of a bar as a percentage of the largest value; 0 when every value is 0. */
export function barPercent(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0
  return Math.max(1, Math.round((value / max) * 100))
}

export function seriesTotal(series: Series, key: string): number {
  return series.points.reduce((sum, point) => sum + (typeof point[key] === 'number' ? (point[key] as number) : 0), 0)
}

export function bucketLabel(start: string, bucket: RangeView['bucket']): string {
  if (bucket === 'day') return formatUtcDay(start)
  if (bucket === 'week') return `Week of ${formatUtcDay(start)}`
  const time = dayTime(start)
  return time === null
    ? start
    : new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(time))
}

export function countEntries(
  counts: Record<string, number>,
  label: (key: string) => string = statusLabel,
): Array<{ key: string; label: string; value: number }> {
  return Object.entries(counts).map(([key, value]) => ({ key, label: label(key), value }))
}
