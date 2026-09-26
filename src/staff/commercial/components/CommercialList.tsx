import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { commercialStatusLabel } from '../../../lib/commercialFormat.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { Pager } from '../../components/Pager.tsx'
import { usePagedList } from '../../hooks/usePagedList.ts'
import { STAFF_SEARCH_MAX, type ListQuery } from '../../lib/paging.ts'
import { useOrganizationScope } from '../../scope/OrganizationScopeContext.ts'
import type { Paged } from '../../types.ts'
import { commercialOrganizationFilter } from '../transitions.ts'

type Filters = { q: string; status: string }
const EMPTY: Filters = { q: '', status: '' }

/** Server-paged commercial list with search and status filters, scoped to the selected organization. */
export function CommercialList<T extends { id: string }>({
  name,
  noun,
  searchHint,
  statuses,
  extraFilters = {},
  load,
  href,
  renderRow,
}: {
  name: string
  noun: string
  searchHint: string
  statuses: readonly string[]
  extraFilters?: Record<string, string | undefined>
  load: (query: ListQuery) => Promise<Paged<T>>
  href: (row: T) => string
  renderRow: (row: T) => ReactNode
}) {
  const { organizationId } = useOrganizationScope()
  const [draft, setDraft] = useState<Filters>(EMPTY)
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const list = usePagedList(
    `commercial-${name}`,
    { ...filters, ...extraFilters, organizationId: commercialOrganizationFilter(organizationId) },
    load,
  )

  const apply = (event: FormEvent) => {
    event.preventDefault()
    setFilters(draft)
  }

  return (
    <>
      <form className="staff-filters" role="search" aria-label={`Filter ${noun}`} onSubmit={apply}>
        <div className="staff-filter-grid">
          <div>
            <label htmlFor={`${name}-search`}>Search</label>
            <input
              id={`${name}-search`}
              type="search"
              maxLength={STAFF_SEARCH_MAX}
              value={draft.q}
              aria-describedby={`${name}-search-hint`}
              onChange={(event) => setDraft({ ...draft, q: event.target.value })}
            />
            <p id={`${name}-search-hint`} className="staff-meta">
              {searchHint}
            </p>
          </div>
          <div>
            <label htmlFor={`${name}-status`}>Status</label>
            <select id={`${name}-status`} value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
              <option value="">Any status</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {commercialStatusLabel(status)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="staff-actions">
          <button className="button button-small" type="submit">
            Apply filters
          </button>
          <button
            className="button button-small staff-button-secondary"
            type="button"
            onClick={() => {
              setDraft(EMPTY)
              setFilters(EMPTY)
            }}
          >
            Clear
          </button>
        </div>
      </form>
      {list.status === 'loading' ? <LoadingState label={`Loading ${noun}`} /> : null}
      {list.status === 'error' ? <ErrorState message={list.error ?? `The ${noun} could not be loaded.`} onRetry={list.reload} /> : null}
      {list.status === 'empty' ? (
        <EmptyState title={`No ${noun}`} message={`No accessible ${noun} match this context and these filters.`} />
      ) : null}
      {list.status === 'ready' && list.data ? (
        <>
          <ul className="staff-list">
            {list.data.data.map((row) => (
              <li key={row.id}>
                <Link to={href(row)}>{renderRow(row)}</Link>
              </li>
            ))}
          </ul>
          <Pager meta={list.data.meta} onPage={list.setPage} label={noun} />
        </>
      ) : null}
    </>
  )
}
