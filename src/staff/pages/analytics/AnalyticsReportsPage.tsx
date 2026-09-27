import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { formatCount, formatDuration, rangeParams } from '../../../lib/analyticsFormat.ts'
import { formatMoney } from '../../../lib/commercialFormat.ts'
import { saveBlob } from '../../lib/download.ts'
import { downloadAnalyticsReport, fetchAnalyticsReport, type ExportFormat } from '../../analytics/api.ts'
import { AnalyticsStatusView, DeniedArea, PeriodSummary } from '../../analytics/components.tsx'
import { useAnalyticsOutlet } from '../../analytics/outlet.ts'
import { SavedReports } from '../../analytics/SavedReports.tsx'
import { REPORT_TITLES } from '../../analytics/savedReportFormat.ts'
import { REPORT_KEYS, type ReportColumn, type ReportKey, type SavedReport } from '../../analytics/types.ts'
import { analyticsFailure, useAnalyticsQuery } from '../../analytics/useAnalyticsQuery.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { StaffApiError } from '../../lib/errors.ts'
import { canReadAnalyticsReport } from '../../lib/permissions.ts'
import { useOrganizationScope } from '../../scope/OrganizationScopeContext.ts'

function cell(column: ReportColumn, row: Record<string, string | number | null>) {
  const value = row[column.key]
  if (value === null || value === undefined) return 'Not available'
  if (column.type === 'count') return formatCount(Number(value))
  if (column.type === 'seconds') return formatDuration(Number(value))
  if (column.type === 'money') return typeof row.currency === 'string' ? formatMoney(String(value), row.currency) : String(value)
  return String(value)
}

export function AnalyticsReportsPage() {
  const { session, handleUnauthorized } = useStaffAuth()
  const { query, queryKey } = useAnalyticsOutlet()
  const available = REPORT_KEYS.filter((key) => canReadAnalyticsReport(session, key))
  const [selected, setSelected] = useState<ReportKey | ''>('')
  const key = selected && available.includes(selected) ? selected : available[0]
  const [exporting, setExporting] = useState<ExportFormat | null>(null)
  const [exportMessage, setExportMessage] = useState<string | null>(null)
  const [, setParams] = useSearchParams()
  const { setOrganizationId } = useOrganizationScope()
  const state = useAnalyticsQuery(`report:${key}:${queryKey}`, () =>
    key ? fetchAnalyticsReport(key, query) : Promise.reject(new Error('denied')),
  )
  if (!key) return <DeniedArea />

  const open = (saved: SavedReport) => {
    setSelected(saved.reportKey)
    setOrganizationId(saved.scope.kind === 'UNASSIGNED' ? 'unassigned' : (saved.scope.organizationId ?? ''))
    const range = rangeParams({ preset: saved.range.preset, from: saved.range.from ?? undefined, to: saved.range.to ?? undefined })
    setParams(new URLSearchParams(Object.entries(range).filter((entry): entry is [string, string] => Boolean(entry[1]))))
  }

  const exportFile = async (format: ExportFormat) => {
    setExporting(format)
    setExportMessage(null)
    try {
      const { blob, filename } = await downloadAnalyticsReport(key, query, format)
      saveBlob(blob, filename)
      setExportMessage(`Downloaded ${filename}.`)
    } catch (caught) {
      if (caught instanceof StaffApiError && caught.status === 401) {
        handleUnauthorized()
        return
      }
      setExportMessage(analyticsFailure(caught).message)
    } finally {
      setExporting(null)
    }
  }

  const report = state.data?.data.report
  return (
    <>
      <div className="analytics-report-bar">
        <div>
          <label htmlFor="analytics-report">Report</label>
          <select id="analytics-report" value={key} onChange={(event) => setSelected(event.target.value as ReportKey)}>
            {available.map((item) => (
              <option key={item} value={item}>
                {REPORT_TITLES[item]}
              </option>
            ))}
          </select>
        </div>
        <div className="analytics-report-actions">
          <button
            className="button button-small"
            type="button"
            onClick={() => void exportFile('csv')}
            disabled={exporting !== null || state.status !== 'ready'}
          >
            {exporting === 'csv' ? 'Preparing CSV…' : 'Download CSV'}
          </button>
          <button
            className="button button-small"
            type="button"
            onClick={() => void exportFile('pdf')}
            disabled={exporting !== null || state.status !== 'ready'}
          >
            {exporting === 'pdf' ? 'Preparing PDF…' : 'Download PDF'}
          </button>
        </div>
      </div>
      <p className="analytics-note" aria-live="polite">
        {exportMessage ??
          'The CSV and PDF contain exactly the table below for the selected period and scope. Each download is recorded in the security audit log.'}
      </p>
      {state.status !== 'ready' || !state.data || !report ? (
        <AnalyticsStatusView state={state} label="report" />
      ) : (
        <>
          <PeriodSummary range={state.data.data.range} scope={state.data.data.scope} />
          {report.columns.length === 0 || report.rows.length === 0 ? (
            <p className="analytics-empty" role="note">
              No rows for this report in the selected scope.
            </p>
          ) : (
            <div className="staff-table-wrap" role="region" aria-label={report.title} tabIndex={0}>
              <table className="staff-table analytics-breakdown">
                <caption>
                  {report.title}: {formatCount(state.data.meta.rowCount)} {state.data.meta.rowCount === 1 ? 'row' : 'rows'}
                </caption>
                <thead>
                  <tr>
                    {report.columns.map((column) => (
                      <th key={column.key} scope="col" className={column.type === 'text' ? undefined : 'analytics-num'}>
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row, index) => (
                    <tr key={`${String(row.organization)}-${String(row.currency ?? '')}-${index}`}>
                      {report.columns.map((column, columnIndex) =>
                        columnIndex === 0 ? (
                          <th key={column.key} scope="row">
                            {cell(column, row)}
                          </th>
                        ) : (
                          <td key={column.key} className={column.type === 'text' ? undefined : 'analytics-num'}>
                            {cell(column, row)}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {state.data.meta.truncated ? (
            <p className="analytics-note" role="note">
              Only the first {formatCount(state.data.meta.rowCount)} rows are shown and exported. Narrow the organization scope to see the rest.
            </p>
          ) : null}
        </>
      )}
      <SavedReports reportKey={key} query={query} onOpen={open} />
    </>
  )
}
