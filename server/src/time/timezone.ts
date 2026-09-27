/**
 * IANA timezone helpers built on Intl, so DST rules come from the runtime's time zone database.
 * Calendar days are 'YYYY-MM-DD' strings; instants are Date objects (UTC internally).
 */

export const DEFAULT_TIMEZONE = 'UTC'

const DAY_MS = 86_400_000
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/

let supported: Set<string> | null = null

function supportedTimezones(): Set<string> {
  if (!supported) supported = new Set([DEFAULT_TIMEZONE, ...Intl.supportedValuesOf('timeZone')])
  return supported
}

/** Accepts canonical IANA identifiers known to the runtime (plus 'UTC'). Offsets and abbreviations are refused. */
export function isIanaTimezone(value: unknown): value is string {
  return typeof value === 'string' && NAME_PATTERN.test(value) && supportedTimezones().has(value)
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(timezone: string): Intl.DateTimeFormat {
  let format = formatters.get(timezone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formatters.set(timezone, format)
  }
  return format
}

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number }

export function zonedParts(instant: Date, timezone: string): Parts {
  const parts: Record<string, number> = {}
  for (const part of formatter(timezone).formatToParts(instant)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour === 24 ? 0 : parts.hour,
    minute: parts.minute,
    second: parts.second,
  }
}

/** Local wall-clock time minus UTC, in milliseconds, at the given instant. */
export function offsetMs(instant: Date, timezone: string): number {
  const p = zonedParts(instant, timezone)
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return wall - Math.floor(instant.getTime() / 1000) * 1000
}

const pad = (value: number, width = 2) => String(value).padStart(width, '0')

/** The calendar day an instant falls on in the timezone. */
export function localDay(instant: Date, timezone: string): string {
  const p = zonedParts(instant, timezone)
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`
}

export function parseDayParts(day: string): [number, number, number] | null {
  if (!DAY_PATTERN.test(day)) return null
  const [year, month, date] = day.split('-').map(Number)
  const check = new Date(Date.UTC(year, month - 1, date))
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== date) return null
  return [year, month, date]
}

export function addDaysToDay(day: string, days: number): string {
  const parts = parseDayParts(day)
  if (!parts) throw new RangeError(`Invalid day: ${day}`)
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]) + days * DAY_MS).toISOString().slice(0, 10)
}

/** ISO weekday of a calendar day: Monday = 1 … Sunday = 7. */
export function isoWeekday(day: string): number {
  const parts = parseDayParts(day)
  if (!parts) throw new RangeError(`Invalid day: ${day}`)
  const weekday = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay()
  return weekday === 0 ? 7 : weekday
}

/**
 * The instant at which the local wall clock in `timezone` shows `day` + `minuteOfDay`.
 * Ambiguous times (clocks turned back) resolve to the first occurrence; times inside a DST gap
 * resolve to the instant the gap starts plus the skipped offset, matching common library behaviour.
 */
export function zonedTimeToUtc(day: string, minuteOfDay: number, timezone: string): Date {
  const parts = parseDayParts(day)
  if (!parts) throw new RangeError(`Invalid day: ${day}`)
  const wall = Date.UTC(parts[0], parts[1] - 1, parts[2], 0, minuteOfDay)
  const firstOffset = offsetMs(new Date(wall), timezone)
  let instant = wall - firstOffset
  const secondOffset = offsetMs(new Date(instant), timezone)
  if (secondOffset !== firstOffset) {
    const retry = wall - secondOffset
    if (offsetMs(new Date(retry), timezone) === secondOffset) instant = retry
  }
  return new Date(instant)
}

export function zonedMidnight(day: string, timezone: string): Date {
  return zonedTimeToUtc(day, 0, timezone)
}
