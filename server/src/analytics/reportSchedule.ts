import { addDaysToDay, isoWeekday, localDay, zonedMidnight } from '../time/timezone.ts'

export const SCHEDULE_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const
export type ScheduleFrequency = (typeof SCHEDULE_FREQUENCIES)[number]

/**
 * Schedule slots are local midnights in the report's timezone: every day, every Monday, or the first
 * of every month. A run for a slot reports the calendar days completed before it.
 */
function slotDays(frequency: ScheduleFrequency, day: string): { current: string; next: string } {
  if (frequency === 'DAILY') return { current: day, next: addDaysToDay(day, 1) }
  if (frequency === 'WEEKLY') {
    const monday = addDaysToDay(day, 1 - isoWeekday(day))
    return { current: monday, next: addDaysToDay(monday, 7) }
  }
  const [year, month] = day.split('-').map(Number)
  const first = `${day.slice(0, 7)}-01`
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`
  return { current: first, next }
}

/** The most recent slot at or before `now`. */
export function latestSlotAtOrBefore(frequency: ScheduleFrequency, now: Date, timezone: string): Date {
  const { current } = slotDays(frequency, localDay(now, timezone))
  return zonedMidnight(current, timezone)
}

/** The first slot strictly after `now`. */
export function nextSlotAfter(frequency: ScheduleFrequency, now: Date, timezone: string): Date {
  const { current, next } = slotDays(frequency, localDay(now, timezone))
  const slot = zonedMidnight(current, timezone)
  return slot.getTime() > now.getTime() ? slot : zonedMidnight(next, timezone)
}
