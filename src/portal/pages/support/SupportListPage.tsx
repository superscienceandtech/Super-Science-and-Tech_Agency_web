import { useState } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import {
  categoryLabel,
  formatDateTime,
  priorityLabel,
  TICKET_STATUSES,
  ticketStatusLabel,
  ticketTone,
  type TicketStatus,
} from '../../../lib/supportFormat.ts'
import { useClientAuth } from '../../auth/ClientAuthContext.ts'
import { ClientPager, CommercialGate } from '../../commercial/components.tsx'
import { useClientPage } from '../../commercial/useClientPage.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { canCreateSupport, canReadSupport } from '../../lib/permissions.ts'
import { listClientTickets } from '../../support/api.ts'

export function SupportListPage() {
  const { session } = useClientAuth()
  return (
    <section className="portal-page">
      <PageMeta path="/portal/support" />
      <p className="portal-kicker">Help</p>
      <div className="portal-card-head">
        <h1>Support</h1>
        {session?.activeOrganization && canCreateSupport(session) ? (
          <Link className="button button-small" to="/portal/support/new">
            New ticket
          </Link>
        ) : null}
      </div>
      <p className="portal-lede">
        Ask your agency for help with this organization&apos;s projects, access, or billing. Every ticket and reply is shared with
        everyone in your organization who can view support.
      </p>
      <CommercialGate permission="portal.support.read" what="support tickets">
        <TicketList />
      </CommercialGate>
    </section>
  )
}

function TicketList() {
  const { session } = useClientAuth()
  const [status, setStatus] = useState<TicketStatus | ''>('')
  const list = useClientPage(`client-support:${status}`, canReadSupport(session), (page) =>
    listClientTickets(page, status || undefined),
  )
  const organization = session?.activeOrganization?.name ?? 'this organization'

  return (
    <>
      <div className="portal-toolbar">
        <label htmlFor="support-status-filter">Status</label>
        <select
          id="support-status-filter"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as TicketStatus | '')
            list.setPage(1)
          }}
        >
          <option value="">All tickets</option>
          {TICKET_STATUSES.map((value) => (
            <option key={value} value={value}>
              {ticketStatusLabel(value, 'client')}
            </option>
          ))}
        </select>
      </div>
      {list.status === 'loading' ? (
        <LoadingState label="Loading support tickets" />
      ) : list.status === 'error' ? (
        <ErrorState message={list.error ?? 'Support tickets could not be loaded.'} onRetry={list.reload} />
      ) : list.status === 'empty' || !list.data ? (
        <EmptyState
          title={status ? 'No tickets with this status' : 'No support tickets yet'}
          body={status ? 'Choose another status to see more tickets.' : 'When you or your agency open a ticket, it appears here.'}
        />
      ) : (
        <>
          <div className="portal-table-wrap" role="region" aria-label="Support tickets" tabIndex={0}>
            <table className="portal-data-table portal-support-table">
              <caption>Support tickets for {organization}, most recently updated first</caption>
              <thead>
                <tr>
                  <th scope="col">Ticket</th>
                  <th scope="col">Subject</th>
                  <th scope="col">Status</th>
                  <th scope="col">Priority</th>
                  <th scope="col">Category</th>
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((ticket) => (
                  <tr key={ticket.number}>
                    <th scope="row">
                      <Link to={`/portal/support/${ticket.number}`}>{ticket.number}</Link>
                    </th>
                    <td>{ticket.subject}</td>
                    <td>
                      <StatusBadge label={ticketStatusLabel(ticket.status, 'client')} tone={ticketTone(ticket.status)} />
                    </td>
                    <td>{priorityLabel(ticket.priority)}</td>
                    <td>{categoryLabel(ticket.category)}</td>
                    <td>
                      <time dateTime={ticket.updatedAt}>{formatDateTime(ticket.updatedAt)}</time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ClientPager meta={list.data.meta} onPage={list.setPage} label="Support tickets" />
        </>
      )}
    </>
  )
}
