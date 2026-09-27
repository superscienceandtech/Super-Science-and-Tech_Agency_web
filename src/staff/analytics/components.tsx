import type { ReactNode } from 'react'
import { rangeLabel } from '../../lib/analyticsFormat.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import type { ScopeView } from './types.ts'
import type { AnalyticsState } from './useAnalyticsQuery.ts'
import type { RangeView } from '../../lib/analyticsFormat.ts'

/** Loading, permission-denied, invalid-range, and error states shared by every analytics view. */
export function AnalyticsStatusView<T>({ state, label }: { state: AnalyticsState<T>; label: string }) {
  if (state.status === 'loading') return <LoadingState label={`Loading ${label}`} />
  if (state.status === 'denied') {
    return <EmptyState title="Not available for your role" message={state.message ?? 'Your staff role does not include this area.'} />
  }
  if (state.status === 'invalid') {
    return (
      <div className="staff-panel analytics-invalid" role="alert">
        <h2>Period or organization not accepted</h2>
        <p>{state.message}</p>
        <p>
          Choose another period or organization above. Ranges are whole calendar days in the organization&apos;s timezone (UTC across
          several organizations), at most 366 days, and cannot end in the future.
        </p>
      </div>
    )
  }
  if (state.status === 'error') {
    return <ErrorState message={state.message ?? `The ${label} could not be loaded.`} onRetry={state.reload} />
  }
  return null
}

export function DeniedArea() {
  return <EmptyState title="Not available for your role" message="Your staff role does not include this analytics area." />
}

function scopeText(scope: ScopeView): string {
  if (scope.kind === 'UNASSIGNED') return 'Unassigned intake (CRM records without an organization)'
  if (scope.kind === 'ORGANIZATION') return scope.organization?.name ?? 'Selected organization'
  return 'All organizations you belong to'
}

const timeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })

export function PeriodSummary({ range, scope, extra }: { range: RangeView; scope: ScopeView; extra?: ReactNode }) {
  return (
    <dl className="analytics-period">
      <div>
        <dt>Period</dt>
        <dd>{rangeLabel(range)}</dd>
      </div>
      <div>
        <dt>Scope</dt>
        <dd>{scopeText(scope)}</dd>
      </div>
      <div>
        <dt>Current figures as of</dt>
        <dd>
          <time dateTime={range.asOf}>{timeFormat.format(new Date(range.asOf))} UTC</time>
        </dd>
      </div>
      {extra}
    </dl>
  )
}

export function NoRecordsNote({ show, children }: { show: boolean; children?: ReactNode }) {
  if (!show) return null
  return (
    <p className="analytics-empty" role="note">
      {children ?? 'No records match this period and scope. Zero values below are real counts, not missing data.'}
    </p>
  )
}

export type Column<Row> = { key: string; label: string; render: (row: Row) => ReactNode; numeric?: boolean }

export function BreakdownTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  empty,
}: {
  caption: string
  columns: ReadonlyArray<Column<Row>>
  rows: readonly Row[]
  rowKey: (row: Row) => string
  empty: string
}) {
  if (rows.length === 0) return <p className="analytics-note">{empty}</p>
  const [first, ...rest] = columns
  return (
    <div className="staff-table-wrap" role="region" aria-label={caption} tabIndex={0}>
      <table className="staff-table analytics-breakdown">
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={column.numeric ? 'analytics-num' : undefined}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              <th scope="row">{first.render(row)}</th>
              {rest.map((column) => (
                <td key={column.key} className={column.numeric ? 'analytics-num' : undefined}>
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Section({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  const id = `analytics-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <section className="analytics-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {note ? <p className="analytics-note">{note}</p> : null}
      {children}
    </section>
  )
}
