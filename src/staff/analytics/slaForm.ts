import type { SlaPolicy, WorkingInterval } from './types.ts'

/** ISO weekdays: Monday = 1 … Sunday = 7, matching the server. */
export const WEEKDAYS: ReadonlyArray<{ day: number; label: string }> = [
  { day: 1, label: 'Monday' },
  { day: 2, label: 'Tuesday' },
  { day: 3, label: 'Wednesday' },
  { day: 4, label: 'Thursday' },
  { day: 5, label: 'Friday' },
  { day: 6, label: 'Saturday' },
  { day: 7, label: 'Sunday' },
]

export type SlaFormValues = {
  enabled: boolean
  timezone: string
  workingHours: WorkingInterval[]
  holidays: string
  firstResponseMinutes: string
  resolutionMinutes: string
}

/** A starting point for a new policy; nothing is saved until a manager submits it. */
export function initialSlaForm(policy: SlaPolicy | null, organizationTimezone: string): SlaFormValues {
  if (policy) {
    return {
      enabled: policy.enabled,
      timezone: policy.timezone,
      workingHours: policy.workingHours.map((interval) => ({ ...interval })),
      holidays: policy.holidays.join('\n'),
      firstResponseMinutes: String(policy.firstResponseMinutes),
      resolutionMinutes: String(policy.resolutionMinutes),
    }
  }
  return {
    enabled: true,
    timezone: organizationTimezone,
    workingHours: [1, 2, 3, 4, 5].map((day) => ({ day, start: '09:00', end: '17:00' })),
    holidays: '',
    firstResponseMinutes: '240',
    resolutionMinutes: '2880',
  }
}

const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

export type SlaFormResult =
  | {
      ok: true
      value: {
        enabled: boolean
        timezone: string
        workingHours: WorkingInterval[]
        holidays: string[]
        firstResponseMinutes: number
        resolutionMinutes: number
      }
    }
  | { ok: false; problem: string }

function minutes(value: string): number {
  const [hours, mins] = value.split(':').map(Number)
  return hours * 60 + mins
}

function realDay(value: string): boolean {
  if (!DAY.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Early feedback only; the server validates the calendar again and is authoritative. */
export function readSlaForm(values: SlaFormValues): SlaFormResult {
  const timezone = values.timezone.trim()
  if (!timezone) return { ok: false, problem: 'Enter an IANA timezone such as Europe/London or UTC.' }
  if (values.workingHours.length === 0) return { ok: false, problem: 'Add at least one working interval.' }
  for (const interval of values.workingHours) {
    if (!TIME.test(interval.start) || !TIME.test(interval.end)) return { ok: false, problem: 'Working hours must be times like 09:00.' }
    if (minutes(interval.start) >= minutes(interval.end)) {
      return { ok: false, problem: 'Each working interval must end after it starts (use 24:00 for midnight).' }
    }
  }
  for (const { day } of WEEKDAYS) {
    const sorted = values.workingHours
      .filter((interval) => interval.day === day)
      .sort((a, b) => minutes(a.start) - minutes(b.start))
    if (sorted.length > 4) return { ok: false, problem: 'At most four working intervals per day.' }
    for (let index = 1; index < sorted.length; index += 1) {
      if (minutes(sorted[index].start) < minutes(sorted[index - 1].end)) {
        return { ok: false, problem: 'Working intervals on the same day must not overlap.' }
      }
    }
  }
  const holidays = [...new Set(values.holidays.split(/[\s,]+/).filter(Boolean))].sort()
  const badDay = holidays.find((day) => !realDay(day))
  if (badDay) return { ok: false, problem: `"${badDay}" is not a date. Enter holidays as YYYY-MM-DD, one per line.` }
  if (holidays.length > 366) return { ok: false, problem: 'At most 366 holidays.' }
  const firstResponseMinutes = Number(values.firstResponseMinutes)
  const resolutionMinutes = Number(values.resolutionMinutes)
  const target = (value: number) => Number.isInteger(value) && value >= 1 && value <= 525_600
  if (!target(firstResponseMinutes) || !target(resolutionMinutes)) {
    return { ok: false, problem: 'Targets must be whole minutes between 1 and 525,600 (one year).' }
  }
  return {
    ok: true,
    value: { enabled: values.enabled, timezone, workingHours: values.workingHours, holidays, firstResponseMinutes, resolutionMinutes },
  }
}
