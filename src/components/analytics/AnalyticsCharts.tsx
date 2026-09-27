import { useId, type ReactNode } from 'react'
import { barPercent, bucketLabel, formatCount, seriesTotal, type Series } from '../../lib/analyticsFormat.ts'

export function KpiCard({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <article className="analytics-kpi">
      <h3>{label}</h3>
      <p className="analytics-kpi-value">{value}</p>
      {detail ? <p className="analytics-kpi-detail">{detail}</p> : null}
    </article>
  )
}

export function KpiGrid({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="analytics-kpis" role="group" aria-label={label}>
      {children}
    </div>
  )
}

/**
 * Categorical counts as a table whose value cells carry a proportional bar.
 * The table is the chart, so screen readers get the same numbers as sighted users.
 */
export function BarTable({
  caption,
  rows,
  valueLabel = 'Count',
  emptyMessage = 'No records in this view.',
}: {
  caption: string
  rows: ReadonlyArray<{ key: string; label: string; value: number }>
  valueLabel?: string
  emptyMessage?: string
}) {
  const max = Math.max(0, ...rows.map((row) => row.value))
  return (
    <div className="analytics-table-wrap">
      <table className="analytics-table analytics-bars">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">{valueLabel}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td>
                <span className="analytics-bar-cell">
                  <span className="analytics-bar-value">{formatCount(row.value)}</span>
                  <span className="analytics-bar-track" aria-hidden="true">
                    <span className="analytics-bar" style={{ width: `${barPercent(row.value, max)}%` }} />
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {max === 0 ? <p className="analytics-note">{emptyMessage}</p> : null}
    </div>
  )
}

/**
 * Column chart over time. The drawing is decorative (aria-hidden); a text summary and a
 * data table with every bucket are the accessible alternative.
 */
export function TrendChart({
  title,
  series,
  keys,
}: {
  title: string
  series: Series
  keys: ReadonlyArray<{ key: string; label: string }>
}) {
  const id = useId()
  const max = Math.max(0, ...series.points.flatMap((point) => keys.map((item) => Number(point[item.key]) || 0)))
  const summary = keys.map((item) => `${item.label}: ${formatCount(seriesTotal(series, item.key))}`).join(', ')
  const bucketNoun = series.bucket === 'day' ? 'day' : series.bucket === 'week' ? 'week' : 'month'
  return (
    <figure className="analytics-trend" aria-labelledby={`${id}-title`}>
      <figcaption id={`${id}-title`}>
        <strong>{title}</strong>
        <span className="analytics-note">
          {' '}
          Per {bucketNoun}, UTC. Total in period: {summary}.
        </span>
      </figcaption>
      {keys.length > 1 ? (
        <ul className="analytics-legend" aria-hidden="true">
          {keys.map((item, index) => (
            <li key={item.key}>
              <span className={`analytics-swatch analytics-series-${index}`} /> {item.label}
            </li>
          ))}
        </ul>
      ) : null}
      {max === 0 ? (
        <p className="analytics-note">No records in this period.</p>
      ) : (
        <div className="analytics-columns" aria-hidden="true">
          {series.points.map((point) => (
            <div className="analytics-column" key={point.start} title={bucketLabel(point.start, series.bucket)}>
              {keys.map((item, index) => (
                <span
                  key={item.key}
                  className={`analytics-column-bar analytics-series-${index}`}
                  style={{ height: `${barPercent(Number(point[item.key]) || 0, max)}%` }}
                />
              ))}
            </div>
          ))}
        </div>
      )}
      <details className="analytics-details">
        <summary>Show data table</summary>
        <div className="analytics-table-wrap">
          <table className="analytics-table">
            <caption>{title} per {bucketNoun}</caption>
            <thead>
              <tr>
                <th scope="col">{series.bucket === 'day' ? 'Day' : series.bucket === 'week' ? 'Week starting' : 'Month'}</th>
                {keys.map((item) => (
                  <th key={item.key} scope="col">
                    {item.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {series.points.map((point) => (
                <tr key={point.start}>
                  <th scope="row">{bucketLabel(point.start, series.bucket)}</th>
                  {keys.map((item) => (
                    <td key={item.key}>{formatCount(Number(point[item.key]) || 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}

export function AmountList({ lines }: { lines: string[] }) {
  if (lines.length === 1) return <>{lines[0]}</>
  return (
    <span className="analytics-amounts">
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  )
}
