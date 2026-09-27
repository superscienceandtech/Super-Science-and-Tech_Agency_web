import { useState, type FormEvent } from 'react'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { saveBlob } from '../lib/download.ts'
import { StaffApiError, userSafeError } from '../lib/errors.ts'
import {
  createSavedReport,
  deleteReportSchedule,
  deleteSavedReport,
  downloadReportRun,
  listReportRuns,
  listSavedReports,
  saveReportSchedule,
  type AnalyticsQuery,
  type ExportFormat,
} from './api.ts'
import { Section } from './components.tsx'
import { FREQUENCY_LABELS, formatUtcTime, REPORT_TITLES, runText, savedRangeText, savedScopeText, scheduleText } from './savedReportFormat.ts'
import { SCHEDULE_FREQUENCIES, type ReportKey, type ReportRun, type SavedReport, type ScheduleFrequency } from './types.ts'
import { useAnalyticsQuery } from './useAnalyticsQuery.ts'

/** Saved report configurations are private to their owner. They store a report, a range rule, and a scope; never results. */
export function SavedReports({
  reportKey,
  query,
  onOpen,
}: {
  reportKey: ReportKey
  query: AnalyticsQuery
  onOpen: (report: SavedReport) => void
}) {
  const [tick, setTick] = useState(0)
  const state = useAnalyticsQuery(`saved-reports:${tick}`, () => listSavedReports())
  const reload = () => setTick((value) => value + 1)
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { handleUnauthorized } = useStaffAuth()

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true)
    setMessage(null)
    try {
      await work()
      setMessage(done)
      reload()
    } catch (caught) {
      if (caught instanceof StaffApiError && caught.status === 401) {
        handleUnauthorized()
        return
      }
      setMessage(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setMessage('Enter a name for the saved report.')
      return
    }
    void run(async () => {
      await createSavedReport({
        name: trimmed,
        reportKey,
        preset: query.range.preset,
        from: query.range.preset === 'CUSTOM' ? query.range.from : undefined,
        to: query.range.preset === 'CUSTOM' ? query.range.to : undefined,
        organizationId: query.organizationId || undefined,
      })
      setName('')
    }, `Saved "${trimmed}".`)
  }

  return (
    <Section
      title="Saved and scheduled reports"
      note="Saved reports are visible only to you. A schedule stores a copy of the report at each run for you to download here; nothing is emailed or sent. Runs happen when the server's scheduled job runs."
    >
      <form className="analytics-inline-form" onSubmit={save} aria-label="Save this report">
        <label htmlFor="saved-report-name">Save the current report, period, and scope as</label>
        <div>
          <input id="saved-report-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="Report name" />
          <button className="button button-small" type="submit" disabled={busy}>
            Save report
          </button>
        </div>
      </form>
      <p className="analytics-note" aria-live="polite">
        {message ?? ''}
      </p>
      {state.status === 'loading' ? <p className="analytics-note">Loading saved reports…</p> : null}
      {state.status !== 'loading' && state.status !== 'ready' ? <p className="analytics-note">{state.message}</p> : null}
      {state.status === 'ready' && state.data ? (
        state.data.length === 0 ? (
          <p className="analytics-note">You have no saved reports.</p>
        ) : (
          <ul className="analytics-saved-list">
            {state.data.map((report) => (
              <SavedReportItem key={report.id} report={report} busy={busy} run={run} onOpen={onOpen} />
            ))}
          </ul>
        )
      ) : null}
    </Section>
  )
}

function SavedReportItem({
  report,
  busy,
  run,
  onOpen,
}: {
  report: SavedReport
  busy: boolean
  run: (work: () => Promise<unknown>, done: string) => Promise<void>
  onOpen: (report: SavedReport) => void
}) {
  const [frequency, setFrequency] = useState<ScheduleFrequency>(report.schedule?.frequency ?? 'WEEKLY')
  const [showRuns, setShowRuns] = useState(false)
  const schedule = report.schedule
  const schedulable = report.readable && report.range.preset !== 'CUSTOM'
  const headingId = `saved-report-${report.id}`

  return (
    <li className="analytics-saved-item" aria-labelledby={headingId}>
      <div className="analytics-saved-head">
        <h3 id={headingId}>{report.name}</h3>
        <p>
          {REPORT_TITLES[report.reportKey]}, {savedRangeText(report.range)}, {savedScopeText(report.scope)}
        </p>
        <p className="analytics-muted">{scheduleText(report.schedule)}</p>
        {!report.readable ? <p className="analytics-muted">Your role no longer includes this report.</p> : null}
      </div>
      <div className="analytics-saved-actions">
        <button type="button" className="button button-small" disabled={!report.readable} onClick={() => onOpen(report)}>
          Open
        </button>
        {schedulable ? (
          <>
            <select
              aria-label={`Schedule frequency for ${report.name}`}
              value={frequency}
              onChange={(event) => setFrequency(event.target.value as ScheduleFrequency)}
            >
              {SCHEDULE_FREQUENCIES.map((value) => (
                <option key={value} value={value}>
                  {FREQUENCY_LABELS[value]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="button button-small button-quiet"
              disabled={busy}
              onClick={() => void run(() => saveReportSchedule(report.id, { frequency, enabled: true }), `Scheduled "${report.name}".`)}
            >
              {report.schedule ? 'Update schedule' : 'Schedule'}
            </button>
            {schedule ? (
              <>
                <button
                  type="button"
                  className="button button-small button-quiet"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => saveReportSchedule(report.id, { frequency: schedule.frequency, enabled: !schedule.enabled }),
                      schedule.enabled ? 'Schedule paused.' : 'Schedule resumed.',
                    )
                  }
                >
                  {schedule.enabled ? 'Pause' : 'Resume'}
                </button>
                <button
                  type="button"
                  className="button button-small button-quiet"
                  disabled={busy}
                  onClick={() => void run(() => deleteReportSchedule(report.id), 'Schedule removed.')}
                >
                  Remove schedule
                </button>
              </>
            ) : null}
          </>
        ) : null}
        {report.schedule ? (
          <button type="button" className="button button-small button-quiet" aria-expanded={showRuns} onClick={() => setShowRuns((value) => !value)}>
            {showRuns ? 'Hide runs' : 'Show runs'}
          </button>
        ) : null}
        <button
          type="button"
          className="button button-small button-quiet"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Delete the saved report "${report.name}" and its stored runs?`)) {
              void run(() => deleteSavedReport(report.id), `Deleted "${report.name}".`)
            }
          }}
        >
          Delete
        </button>
      </div>
      {showRuns ? <RunList reportId={report.id} /> : null}
    </li>
  )
}

function RunList({ reportId }: { reportId: string }) {
  const state = useAnalyticsQuery(`report-runs:${reportId}`, () => listReportRuns(reportId))
  const [message, setMessage] = useState<string | null>(null)
  const { handleUnauthorized } = useStaffAuth()

  const download = async (runItem: ReportRun, format: ExportFormat) => {
    setMessage(null)
    try {
      const { blob, filename } = await downloadReportRun(runItem.id, format)
      saveBlob(blob, filename)
      setMessage(`Downloaded ${filename}.`)
    } catch (caught) {
      if (caught instanceof StaffApiError && caught.status === 401) {
        handleUnauthorized()
        return
      }
      setMessage(userSafeError(caught))
    }
  }

  if (state.status === 'loading') return <p className="analytics-note">Loading runs…</p>
  if (state.status !== 'ready' || !state.data) return <p className="analytics-note">{state.message}</p>
  if (state.data.length === 0) return <p className="analytics-note">No runs yet. The first run happens at the next scheduled time.</p>
  return (
    <div className="analytics-runs">
      <ul>
        {state.data.map((runItem) => (
          <li key={runItem.id}>
            <span>
              <time dateTime={runItem.generatedAt}>{formatUtcTime(runItem.generatedAt)}</time>: {runText(runItem)}
            </span>
            {runItem.status === 'SUCCEEDED' ? (
              <span className="analytics-run-actions">
                <button type="button" className="button button-small button-quiet" onClick={() => void download(runItem, 'csv')}>
                  CSV
                </button>
                <button type="button" className="button button-small button-quiet" onClick={() => void download(runItem, 'pdf')}>
                  PDF
                </button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="analytics-note" aria-live="polite">
        {message ?? ''}
      </p>
    </div>
  )
}
