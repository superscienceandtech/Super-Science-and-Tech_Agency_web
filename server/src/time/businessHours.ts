import { addDaysToDay, isIanaTimezone, isoWeekday, localDay, parseDayParts, zonedTimeToUtc } from './timezone.ts'

/**
 * Business-time arithmetic for a configurable weekly calendar in one IANA timezone.
 * Nothing here assumes a universal schedule: every organization supplies its own calendar.
 */

/** ISO weekday (1 = Monday … 7 = Sunday) with local wall-clock times 'HH:MM'. `end` may be '24:00'. */
export type WorkingInterval = { day: number; start: string; end: string }

export type BusinessCalendar = {
  timezone: string
  intervals: readonly WorkingInterval[]
  /** Local calendar days ('YYYY-MM-DD') with no working time. */
  holidays: readonly string[]
}

export const MAX_INTERVALS_PER_DAY = 4
export const MAX_HOLIDAYS = 366
/** Longest span evaluated in one call (about 30 years). Longer spans are refused, not truncated. */
export const MAX_SPAN_DAYS = 11_000

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$|^24:00$/

export function minuteOfDay(value: string): number | null {
  if (!TIME.test(value)) return null
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

/** Returns a problem description, or null when the calendar is usable. */
export function calendarProblem(calendar: BusinessCalendar): string | null {
  if (!isIanaTimezone(calendar.timezone)) return 'timezone must be an IANA timezone such as UTC or Asia/Dhaka.'
  if (calendar.intervals.length === 0) return 'At least one working interval is required.'
  const byDay = new Map<number, Array<[number, number]>>()
  for (const interval of calendar.intervals) {
    if (!Number.isInteger(interval.day) || interval.day < 1 || interval.day > 7) return 'Working days are 1 (Monday) to 7 (Sunday).'
    const start = minuteOfDay(interval.start)
    const end = minuteOfDay(interval.end)
    if (start === null || end === null || start === 24 * 60) return 'Working hours use HH:MM between 00:00 and 24:00.'
    if (end <= start) return 'Each working interval must end after it starts.'
    const list = byDay.get(interval.day) ?? []
    list.push([start, end])
    byDay.set(interval.day, list)
  }
  for (const list of byDay.values()) {
    if (list.length > MAX_INTERVALS_PER_DAY) return `At most ${MAX_INTERVALS_PER_DAY} working intervals per day.`
    list.sort((a, b) => a[0] - b[0])
    for (let index = 1; index < list.length; index += 1) {
      if (list[index][0] < list[index - 1][1]) return 'Working intervals on the same day must not overlap.'
    }
  }
  if (calendar.holidays.length > MAX_HOLIDAYS) return `At most ${MAX_HOLIDAYS} holidays.`
  if (new Set(calendar.holidays).size !== calendar.holidays.length) return 'Holidays must not repeat.'
  if (calendar.holidays.some((day) => !parseDayParts(day))) return 'Holidays must be real calendar dates (YYYY-MM-DD).'
  return null
}

/**
 * Evaluates business time for many spans against one calendar. Each local day's working intervals are
 * converted to UTC once and reused, so evaluating many tickets over the same dates stays cheap.
 */
export class BusinessClock {
  private readonly byWeekday = new Map<number, Array<[number, number]>>()
  private readonly holidays: Set<string>
  private readonly days = new Map<string, Array<[number, number]>>()
  readonly timezone: string

  constructor(calendar: BusinessCalendar) {
    const problem = calendarProblem(calendar)
    if (problem) throw new RangeError(problem)
    this.timezone = calendar.timezone
    this.holidays = new Set(calendar.holidays)
    for (const interval of calendar.intervals) {
      const list = this.byWeekday.get(interval.day) ?? []
      list.push([minuteOfDay(interval.start) as number, minuteOfDay(interval.end) as number])
      this.byWeekday.set(interval.day, list)
    }
  }

  /** Working intervals of one local day as UTC millisecond pairs. */
  private dayIntervals(day: string): Array<[number, number]> {
    const cached = this.days.get(day)
    if (cached) return cached
    const intervals: Array<[number, number]> = []
    if (!this.holidays.has(day)) {
      for (const [start, end] of this.byWeekday.get(isoWeekday(day)) ?? []) {
        const from = zonedTimeToUtc(day, start, this.timezone).getTime()
        const to = end === 24 * 60 ? zonedTimeToUtc(addDaysToDay(day, 1), 0, this.timezone).getTime() : zonedTimeToUtc(day, end, this.timezone).getTime()
        if (to > from) intervals.push([from, to])
      }
    }
    this.days.set(day, intervals)
    return intervals
  }

  /**
   * Whole seconds of working time in [start, end). Zero when end is not after start.
   * With `stopAbove`, counting stops once the total exceeds it and the partial total is returned.
   */
  seconds(start: Date, end: Date, stopAbove = Number.POSITIVE_INFINITY): number {
    const from = start.getTime()
    const to = end.getTime()
    if (!(to > from)) return 0
    const firstDay = localDay(new Date(from), this.timezone)
    const lastDay = localDay(new Date(to), this.timezone)
    let total = 0
    let day = addDaysToDay(firstDay, -1)
    const stop = addDaysToDay(lastDay, 1)
    for (let guard = 0; day <= stop; guard += 1) {
      if (guard > MAX_SPAN_DAYS) throw new RangeError('The span is too long to evaluate.')
      for (const [open, close] of this.dayIntervals(day)) {
        const overlap = Math.min(close, to) - Math.max(open, from)
        if (overlap > 0) total += overlap
      }
      if (total > stopAbove * 1000) break
      day = addDaysToDay(day, 1)
    }
    return Math.floor(total / 1000)
  }
}

export function businessSeconds(calendar: BusinessCalendar, start: Date, end: Date): number {
  return new BusinessClock(calendar).seconds(start, end)
}
