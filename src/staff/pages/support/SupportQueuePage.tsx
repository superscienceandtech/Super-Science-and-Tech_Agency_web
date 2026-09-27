import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import {
  categoryLabel,
  formatDateTime,
  priorityLabel,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  ticketStatusLabel,
} from '../../../lib/supportFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { Pager } from '../../components/Pager.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { usePagedList } from '../../hooks/usePagedList.ts'
import { STAFF_SEARCH_MAX } from '../../lib/paging.ts'
import { canCreateSupport } from '../../lib/permissions.ts'
import { listStaffTickets } from '../../support/api.ts'
import type { StaffTicketFilters } from '../../support/types.ts'

const EMPTY: StaffTicketFilters = { q: '', status: '', priority: '', category: '', assignee: '', organizationId: '' }

export function SupportQueuePage() {
  const { session } = useStaffAuth()
  const organizations = session?.organizations ?? []
  const [draft, setDraft] = useState<StaffTicketFilters>(EMPTY)
  const [filters, setFilters] = useState<StaffTicketFilters>(EMPTY)
  const list = usePagedList('support-tickets', filters, listStaffTickets)

  const apply = (event: FormEvent) => {
    event.preventDefault()
    setFilters(draft)
  }
  const field = (key: keyof StaffTicketFilters) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => setDraft({ ...draft, [key]: event.target.value }),
  })

  return (
    <section className="staff-page">
      <PageMeta path="/staff/support" />
      <p className="staff-kicker">Support</p>
      <div className="staff-page-head">
        <h1>Support queue</h1>
        {canCreateSupport(session) && organizations.length > 0 ? (
          <Link className="button button-small" to="/staff/support/new">
            New ticket
          </Link>
        ) : null}
      </div>
      <p className="staff-lede">
        Tickets from organizations you belong to. Membership, not role, decides which organizations appear here.
      </p>
      {organizations.length === 0 ? (
        <EmptyState title="No organization membership" message="Support tickets appear once you are added to an organization." />
      ) : (
        <>
          <form className="staff-filters" role="search" aria-label="Filter support tickets" onSubmit={apply}>
            <div className="staff-filter-grid">
              <div>
                <label htmlFor="support-search">Search</label>
                <input
                  id="support-search"
                  type="search"
                  maxLength={STAFF_SEARCH_MAX}
                  aria-describedby="support-search-hint"
                  {...field('q')}
                />
                <p id="support-search-hint" className="staff-meta">
                  Subject, ticket number, or organization name.
                </p>
              </div>
              <div>
                <label htmlFor="support-status">Status</label>
                <select id="support-status" {...field('status')}>
                  <option value="">Any status</option>
                  {TICKET_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {ticketStatusLabel(status, 'staff')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="support-priority">Priority</label>
                <select id="support-priority" {...field('priority')}>
                  <option value="">Any priority</option>
                  {TICKET_PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>
                      {priorityLabel(priority)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="support-category">Category</label>
                <select id="support-category" {...field('category')}>
                  <option value="">Any category</option>
                  {TICKET_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {categoryLabel(category)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="support-assignee">Assignee</label>
                <select id="support-assignee" {...field('assignee')}>
                  <option value="">Anyone</option>
                  <option value="me">Assigned to me</option>
                  <option value="unassigned">Unassigned</option>
                </select>
              </div>
              {organizations.length > 1 ? (
                <div>
                  <label htmlFor="support-organization">Organization</label>
                  <select id="support-organization" {...field('organizationId')}>
                    <option value="">All my organizations</option>
                    {organizations.map((organization) => (
                      <option key={organization.id} value={organization.id}>
                        {organization.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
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
          {list.status === 'loading' ? <LoadingState label="Loading support tickets" /> : null}
          {list.status === 'error' ? (
            <ErrorState message={list.error ?? 'Support tickets could not be loaded.'} onRetry={list.reload} />
          ) : null}
          {list.status === 'empty' ? (
            <EmptyState title="No tickets" message="No support tickets in your organizations match these filters." />
          ) : null}
          {list.status === 'ready' && list.data ? (
            <>
              <div className="staff-table-wrap" role="region" aria-label="Support tickets" tabIndex={0}>
                <table className="staff-table staff-support-table">
                  <caption>Support tickets, most recently updated first</caption>
                  <thead>
                    <tr>
                      <th scope="col">Ticket</th>
                      <th scope="col">Subject</th>
                      <th scope="col">Organization</th>
                      <th scope="col">Status</th>
                      <th scope="col">Priority</th>
                      <th scope="col">Category</th>
                      <th scope="col">Assignee</th>
                      <th scope="col">Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.data.map((ticket) => (
                      <tr key={ticket.id}>
                        <th scope="row">
                          <Link to={`/staff/support/${ticket.id}`}>{ticket.ticketNumber}</Link>
                        </th>
                        <td>{ticket.subject}</td>
                        <td>{ticket.organizationName}</td>
                        <td>
                          <StatusBadge label={ticketStatusLabel(ticket.status, 'staff')} />
                        </td>
                        <td>{priorityLabel(ticket.priority)}</td>
                        <td>{categoryLabel(ticket.category)}</td>
                        <td>{ticket.assignee?.displayName ?? 'Unassigned'}</td>
                        <td>
                          <time dateTime={ticket.updatedAt}>{formatDateTime(ticket.updatedAt)}</time>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager meta={list.data.meta} onPage={list.setPage} label="Support tickets" />
            </>
          ) : null}
        </>
      )}
    </section>
  )
}
