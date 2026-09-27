import { useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import {
  categoryLabel,
  formatDateTime,
  priorityLabel,
  statusActionLabel,
  ticketStatusLabel,
  ticketTone,
  type TicketStatus,
} from '../../../lib/supportFormat.ts'
import { useClientAuth } from '../../auth/ClientAuthContext.ts'
import { ClientPager, CommercialGate } from '../../commercial/components.tsx'
import { EmptyState } from '../../components/EmptyState.tsx'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { MessageComposer } from '../../components/MessageComposer.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { usePortalQuery } from '../../hooks/usePortalQuery.ts'
import { PortalApiError, userSafeError } from '../../lib/errors.ts'
import { validateMessageBody } from '../../lib/messageDraft.ts'
import { canCreateSupport, canReplySupport } from '../../lib/permissions.ts'
import {
  changeClientTicketStatus,
  getClientTicket,
  isTicketNumber,
  listClientTicketMessages,
  replyToClientTicket,
} from '../../support/api.ts'
import type { ClientTicket, ClientTicketMessage } from '../../support/types.ts'

export function SupportTicketPage() {
  const { number = '' } = useParams()
  return (
    <section className="portal-page">
      <PageMeta path={`/portal/support/${number}`} />
      <p className="portal-kicker">
        <Link to="/portal/support">Support</Link>
      </p>
      <CommercialGate permission="portal.support.read" what="support tickets">
        <TicketDetail number={number} />
      </CommercialGate>
    </section>
  )
}

function TicketDetail({ number }: { number: string }) {
  const { scopeKey } = useClientAuth()
  const location = useLocation()
  const initialNotice = (location.state as { notice?: string } | null)?.notice ?? ''
  const valid = isTicketNumber(number)
  const [version, setVersion] = useState(0)
  const [messagePage, setMessagePage] = useState(1)
  const [notice, setNotice] = useState(initialNotice)
  const ticket = usePortalQuery(
    `client-ticket:${scopeKey}:${number}:${version}`,
    () => (valid ? getClientTicket(number) : Promise.resolve(null)),
    (value) => value === null,
  )
  const messages = usePortalQuery(
    `client-ticket-messages:${scopeKey}:${number}:${messagePage}:${version}`,
    () => (valid ? listClientTicketMessages(number, messagePage) : Promise.resolve(null)),
    (value) => !value || value.data.length === 0,
  )
  const refresh = (message: string, lastPage?: number) => {
    setNotice(message)
    if (lastPage) setMessagePage(lastPage)
    setVersion((value) => value + 1)
  }

  if (!valid || ticket.status === 'empty') {
    return <EmptyState title="Ticket not available" body="This ticket does not exist in the current organization." />
  }
  if (ticket.status === 'loading' && !ticket.data) return <LoadingState label="Loading ticket" />
  if (ticket.status === 'error' || !ticket.data) {
    return <ErrorState message={ticket.error ?? 'This ticket is not available.'} onRetry={ticket.reload} />
  }
  const current = ticket.data

  return (
    <>
      <div className="portal-card-head">
        <h1>{current.subject}</h1>
        <StatusBadge label={ticketStatusLabel(current.status, 'client')} tone={ticketTone(current.status)} />
      </div>
      <p className="portal-status-message" role="status" aria-live="polite">
        {notice}
      </p>
      <dl className="portal-facts">
        <div>
          <dt>Ticket</dt>
          <dd>{current.number}</dd>
        </div>
        <div>
          <dt>Priority</dt>
          <dd>{priorityLabel(current.priority)}</dd>
        </div>
        <div>
          <dt>Category</dt>
          <dd>{categoryLabel(current.category)}</dd>
        </div>
        <div>
          <dt>Opened by</dt>
          <dd>{current.openedBy}</dd>
        </div>
        <div>
          <dt>Opened</dt>
          <dd>
            <time dateTime={current.createdAt}>{formatDateTime(current.createdAt)}</time>
          </dd>
        </div>
        <div>
          <dt>Last update</dt>
          <dd>
            <time dateTime={current.updatedAt}>{formatDateTime(current.updatedAt)}</time>
          </dd>
        </div>
      </dl>
      <TicketActions ticket={current} onChanged={(message) => refresh(message)} />

      <h2 className="portal-section-title">Conversation</h2>
      {messages.status === 'loading' && !messages.data ? (
        <LoadingState label="Loading conversation" />
      ) : messages.status === 'error' ? (
        <ErrorState message={messages.error ?? 'Messages could not be loaded.'} onRetry={messages.reload} />
      ) : messages.data && messages.data.data.length > 0 ? (
        <>
          <Timeline messages={messages.data.data} />
          <ClientPager meta={messages.data.meta} onPage={setMessagePage} label="Conversation" />
        </>
      ) : (
        <p className="portal-meta">No messages yet.</p>
      )}

      <ReplyArea
        ticket={current}
        onSent={(total) => refresh('Your reply was sent.', Math.max(1, Math.ceil(total / (messages.data?.meta.limit ?? 50))))}
      />
    </>
  )
}

function Timeline({ messages }: { messages: ClientTicketMessage[] }) {
  return (
    <ol className="portal-messages" aria-label="Ticket conversation, oldest first">
      {messages.map((message) => (
        <li key={message.position} className={message.senderType === 'STAFF' ? 'is-staff' : 'is-client'}>
          <p className="portal-message-meta">
            <span>
              {message.senderName}
              {message.mine ? ' (you)' : ''}
            </span>
            <time dateTime={message.createdAt}>{formatDateTime(message.createdAt)}</time>
          </p>
          <p className="portal-message-body">{message.body}</p>
        </li>
      ))}
    </ol>
  )
}

function TicketActions({ ticket, onChanged }: { ticket: ClientTicket; onChanged: (message: string) => void }) {
  const { handleUnauthorized } = useClientAuth()
  const [confirming, setConfirming] = useState<TicketStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (ticket.allowedStatuses.length === 0) return null

  const apply = async (status: TicketStatus) => {
    setBusy(true)
    setError(null)
    try {
      await changeClientTicketStatus(ticket.number, status)
      setConfirming(null)
      onChanged(status === 'CLOSED' ? 'The ticket was closed.' : 'The ticket was reopened.')
    } catch (caught) {
      if (caught instanceof PortalApiError && caught.status === 401) {
        handleUnauthorized()
        return
      }
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="portal-ticket-actions">
      {confirming === 'CLOSED' ? (
        <div className="portal-confirm" role="group" aria-labelledby="close-confirm-text">
          <p id="close-confirm-text">Closing is final. Replies stop, and you would open a new ticket for anything else.</p>
          <div className="portal-actions">
            <button className="button button-small" type="button" disabled={busy} onClick={() => void apply('CLOSED')}>
              {busy ? 'Closing…' : 'Confirm close'}
            </button>
            <button className="portal-button-quiet" type="button" disabled={busy} onClick={() => setConfirming(null)}>
              Keep open
            </button>
          </div>
        </div>
      ) : (
        <div className="portal-actions">
          {ticket.allowedStatuses.map((status) => (
            <button
              key={status}
              className={status === 'CLOSED' ? 'portal-button-quiet' : 'button button-small'}
              type="button"
              disabled={busy}
              onClick={() => (status === 'CLOSED' ? setConfirming('CLOSED') : void apply(status))}
            >
              {statusActionLabel(ticket.status, status, 'client')}
            </button>
          ))}
        </div>
      )}
      {error ? (
        <p className="portal-inline-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function ReplyArea({ ticket, onSent }: { ticket: ClientTicket; onSent: (total: number) => void }) {
  const { session, handleUnauthorized } = useClientAuth()
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!ticket.acceptsReplies) {
    return (
      <p className="portal-meta">
        This ticket is closed.{' '}
        {canCreateSupport(session) ? <Link to="/portal/support/new">Open a new ticket</Link> : 'Ask an organization admin to open a new ticket'}{' '}
        if you need more help.
      </p>
    )
  }
  if (!canReplySupport(session)) {
    return <p className="portal-meta">Your role can read this ticket but cannot reply.</p>
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const invalid = validateMessageBody(body)
    if (invalid) {
      setError(invalid)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const message = await replyToClientTicket(ticket.number, body)
      setBody('')
      onSent(message.position)
    } catch (caught) {
      if (caught instanceof PortalApiError && caught.status === 401) {
        handleUnauthorized()
        return
      }
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return <MessageComposer value={body} busy={busy} error={error} onChange={setBody} onSubmit={(event) => void onSubmit(event)} />
}
