import { useState, type FormEvent } from 'react'
import {
  customRangeProblem,
  DATE_PRESETS,
  PRESET_LABELS,
  utcToday,
  type DatePreset,
  type RangeSelection,
} from '../../lib/analyticsFormat.ts'

/** Picks a preset or a custom UTC day range. The server resolves and validates every range. */
export function RangeControls({ value, onChange }: { value: RangeSelection; onChange: (next: RangeSelection) => void }) {
  const [preset, setPreset] = useState<DatePreset>(value.preset)
  const [from, setFrom] = useState(value.from ?? '')
  const [to, setTo] = useState(value.to ?? '')
  const [problem, setProblem] = useState<string | null>(null)
  const today = utcToday()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (preset !== 'CUSTOM') {
      setProblem(null)
      onChange({ preset })
      return
    }
    const issue = customRangeProblem(from, to, today)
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
            <label htmlFor="analytics-from">From (UTC)</label>
            <input
              id="analytics-from"
              type="date"
              min="2000-01-01"
              max={today}
              value={from}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? 'analytics-range-problem' : undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="analytics-to">To (UTC)</label>
            <input
              id="analytics-to"
              type="date"
              min="2000-01-01"
              max={today}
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
