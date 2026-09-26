import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { useStaffQuery } from '../../hooks/useStaffQuery.ts'
import { listKey, listQuery, type ListQuery } from '../../lib/paging.ts'
import type { Paged } from '../../types.ts'

const RELATED_LIMIT = 10

/** The most recent linked records, fetched with one bounded, server-filtered request. */
export function RelatedList<T extends { id: string }>({
  title,
  name,
  filters,
  load,
  href,
  renderRow,
}: {
  title: string
  name: string
  filters: Record<string, string>
  load: (query: ListQuery) => Promise<Paged<T>>
  href: (row: T) => string
  renderRow: (row: T) => ReactNode
}) {
  const query = listQuery({ ...filters, limit: RELATED_LIMIT })
  const result = useStaffQuery(listKey(`related-${name}`, query), () => load(query), (value) => value.data.length === 0)
  const id = `related-${name}`
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {result.status === 'loading' ? <LoadingState label={`Loading ${title.toLowerCase()}`} /> : null}
      {result.status === 'error' ? <ErrorState message={result.error ?? 'These records could not be loaded.'} onRetry={result.reload} /> : null}
      {result.status === 'empty' ? <p>None recorded.</p> : null}
      {result.status === 'ready' && result.data ? (
        <>
          <ul className="staff-list">
            {result.data.data.map((row) => (
              <li key={row.id}>
                <Link to={href(row)}>{renderRow(row)}</Link>
              </li>
            ))}
          </ul>
          {result.data.meta.total > result.data.data.length ? (
            <p className="staff-meta">
              Showing the {result.data.data.length} most recent of {result.data.meta.total}.
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
