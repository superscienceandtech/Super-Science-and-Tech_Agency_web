import { useState } from 'react'
import { formatCount, formatDuration } from '../../../lib/analyticsFormat.ts'
import { formatMoney } from '../../../lib/commercialFormat.ts'
import { saveBlob } from '../../lib/download.ts'
import { downloadAnalyticsCsv, fetchAnalyticsReport } from '../../analytics/api.ts'
import { AnalyticsStatusView, DeniedArea, PeriodSummary } from '../../analytics/components.tsx'
import { useAnalyticsOutlet } from '../../analytics/outlet.ts'
import { REPORT_KEYS, type ReportColumn, type ReportKey } from '../../analytics/types.ts'
import { analyticsFailure, useAnalyticsQuery } from '../../analytics/useAnalyticsQuery.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { StaffApiError } from '../../lib/errors.ts'
import { canReadAnalyticsReport } from '../../lib/permissions.ts'

const REPORT_TITLES: Record<ReportKey, string> = {
  organizations: 'Organization summary',
  crm: 'CRM report',
  projects: 'Project report',
  support: 'Support report',
  commercial: 'Commercial report',
}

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
  const [exporting, setExporting] = useState(false)
  const [exportMessage, setExportMessage] = useState<string | null>(null)
  const state = useAnalyticsQuery(`report:${key}:${queryKey}`, () =>
    key ? fetchAnalyticsReport(key, query) : Promise.reject(new Error('denied')),
  )
  if (!key) return <DeniedArea />

  const exportCsv = async () => {
    setExporting(true)
    setExportMessage(null)
    try {
      const { blob, filename } = await downloadAnalyticsCsv(key, query)
      saveBlob(blob, filename)
      setExportMessage(`Downloaded ${filename}.`)
    } catch (caught) {
      if (caught instanceof StaffApiError && caught.status === 401) {
        handleUnauthorized()
        return
      }
      setExportMessage(analyticsFailure(caught).message)
    } finally {
      setExporting(false)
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
        <button className="button button-small" type="button" onClick={() => void exportCsv()} disabled={exporting || state.status !== 'ready'}>
          {exporting ? 'Preparing CSV…' : 'Download CSV'}
        </button>
      </div>
      <p className="analytics-note" aria-live="polite">
        {exportMessage ?? 'The CSV contains exactly the table below for the selected period and scope. Each download is recorded in the security audit log.'}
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
    </>
  )
}
