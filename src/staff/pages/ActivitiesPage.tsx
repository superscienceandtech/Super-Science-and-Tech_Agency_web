import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchActivities } from '../api/resources.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { Pager } from '../components/Pager.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { usePagedList } from '../hooks/usePagedList.ts'
import { activityTypeLabel, actorLabel, formatDate, leadStatusLabel } from '../lib/labels.ts'
import { isUuid } from '../lib/paging.ts'
import { ACTIVITY_TYPES } from '../lib/payloads.ts'
import { useOrganizationScope } from '../scope/OrganizationScopeContext.ts'

type ActivityFilters = { type: string; from: string; to: string }
const EMPTY_FILTERS: ActivityFilters = { type: '', from: '', to: '' }

const TIME_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function formatTimestamp(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? formatDate(value) : TIME_FORMAT.format(date)
}

export function ActivitiesPage() {
  const { organizationId: scope } = useOrganizationScope()
  const [params] = useSearchParams()
  const requestedLead = params.get('leadId') ?? ''
  const leadId = isUuid(requestedLead) ? requestedLead : ''
  const [draft, setDraft] = useState<ActivityFilters>(EMPTY_FILTERS)
  const [filters, setFilters] = useState<ActivityFilters>(EMPTY_FILTERS)
  const [filterError, setFilterError] = useState<string | null>(null)
  const feed = usePagedList('activities', { ...filters, leadId, organizationId: scope }, fetchActivities)

  const applyFilters = (event: FormEvent) => {
    event.preventDefault()
    if (draft.from && draft.to && draft.from > draft.to) {
      setFilterError('The start date must be on or before the end date.')
      return
    }
    setFilterError(null)
    setFilters(draft)
  }

  return (
    <section className="staff-page">
      <PageMeta path="/staff/activities" />
      <p className="staff-kicker">Activities</p>
      <h1>Activity feed</h1>
      <p className="staff-lede">Newest first, across the leads your account can access.</p>
      {leadId ? (
        <p className="staff-meta">
          Showing one lead&apos;s activity. <Link to="/staff/activities">Show all activity</Link>
        </p>
      ) : null}
      <form className="staff-filters" role="search" aria-label="Filter activity" onSubmit={applyFilters}>
        <div className="staff-filter-grid">
          <div>
            <label htmlFor="activity-type-filter">Type</label>
            <select
              id="activity-type-filter"
              value={draft.type}
              onChange={(event) => setDraft({ ...draft, type: event.target.value })}
            >
              <option value="">All types</option>
              {ACTIVITY_TYPES.map((item) => (
                <option key={item} value={item}>
                  {activityTypeLabel(item)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="activity-from">From</label>
            <input
              id="activity-from"
              type="date"
              value={draft.from}
              onChange={(event) => setDraft({ ...draft, from: event.target.value })}
            />
          </div>
          <div>
            <label htmlFor="activity-to">To</label>
            <input id="activity-to" type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
          </div>
        </div>
        {filterError ? (
          <p className="staff-inline-error" role="alert">
            {filterError}
          </p>
        ) : null}
        <div className="staff-actions">
          <button className="button button-small" type="submit">
            Apply filters
          </button>
          <button
            className="button button-small staff-button-secondary"
            type="button"
            onClick={() => {
              setFilterError(null)
              setDraft(EMPTY_FILTERS)
              setFilters(EMPTY_FILTERS)
            }}
          >
            Clear
          </button>
        </div>
      </form>
      {feed.status === 'loading' ? <LoadingState label="Loading activity" /> : null}
      {feed.status === 'error' ? <ErrorState message={feed.error ?? 'Activity could not be loaded.'} onRetry={feed.reload} /> : null}
      {feed.status === 'empty' ? (
        <EmptyState title="No activity" message="No accessible activity matches these filters." />
      ) : null}
      {feed.status === 'ready' && feed.data ? (
        <>
          <ol className="staff-list">
            {feed.data.data.map((item) => (
              <li key={item.id} className="staff-list-item">
                <strong>{activityTypeLabel(item.type)}</strong>
                <span className="staff-meta">
                  <Link to={`/staff/leads/${item.lead.id}`}>{item.lead.name}</Link>{' '}
                  <StatusBadge label={leadStatusLabel(item.lead.status)} /> · {actorLabel(item)} ·{' '}
                  <time dateTime={item.createdAt}>{formatTimestamp(item.createdAt)}</time>
                </span>
                <p className="staff-text">{item.description}</p>
              </li>
            ))}
          </ol>
          <Pager meta={feed.data.meta} onPage={feed.setPage} label="Activity" />
        </>
      ) : null}
    </section>
  )
}
