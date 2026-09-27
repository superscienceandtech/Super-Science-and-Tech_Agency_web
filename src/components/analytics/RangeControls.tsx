import { useState, type FormEvent } from 'react'
import {
  customRangeProblem,
  DATE_PRESETS,
  latestCalendarDay,
  PRESET_LABELS,
  type DatePreset,
  type RangeSelection,
} from '../../lib/analyticsFormat.ts'

/**
 * Picks a preset or a custom day range. Days are calendar days in the organization's timezone (UTC
 * across several organizations); the server resolves and validates every range.
 */
export function RangeControls({ value, onChange }: { value: RangeSelection; onChange: (next: RangeSelection) => void }) {
  const [preset, setPreset] = useState<DatePreset>(value.preset)
  const [from, setFrom] = useState(value.from ?? '')
  const [to, setTo] = useState(value.to ?? '')
  const [problem, setProblem] = useState<string | null>(null)
  const latest = latestCalendarDay()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (preset !== 'CUSTOM') {
      setProblem(null)
      onChange({ preset })
      return
    }
    const issue = customRangeProblem(from, to, latest)
    setProblem(issue)
    if (!issue) onChange({ preset, from, to })
  }

  return (
    <form className="analytics-range" aria-label="Reporting period" onSubmit={submit} noValidate>
      <div>
        <label htmlFor="analytics-preset">Period</label>
        <select id="analytics-preset" value={preset} onChange={(event) => setPreset(event.target.value as DatePreset)}>
          {DATE_PRESETS.map((key) => (
            <option key={key} value={key}>
              {PRESET_LABELS[key]}
            </option>
          ))}
        </select>
      </div>
      {preset === 'CUSTOM' ? (
        <>
          <div>
            <label htmlFor="analytics-from">From</label>
            <input
              id="analytics-from"
              type="date"
              min="2000-01-01"
              max={latest}
              value={from}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? 'analytics-range-problem' : undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="analytics-to">To</label>
            <input
              id="analytics-to"
              type="date"
              min="2000-01-01"
              max={latest}
              value={to}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? 'analytics-range-problem' : undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
        </>
      ) : null}
      <div className="analytics-range-actions">
        <button className="button button-small" type="submit">
          Apply period
        </button>
      </div>
      {problem ? (
        <p id="analytics-range-problem" className="analytics-range-problem" role="alert">
          {problem}
        </p>
      ) : null}
    </form>
  )
}
