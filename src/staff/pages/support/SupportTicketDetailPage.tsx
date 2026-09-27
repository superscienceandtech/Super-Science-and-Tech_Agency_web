import { useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import {
  categoryLabel,
  formatDateTime,
  priorityLabel,
  statusActionLabel,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  ticketStatusLabel,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from '../../../lib/supportFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx'
import { EmptyState } from '../../components/EmptyState.tsx'
import { ErrorState } from '../../components/ErrorState.tsx'
import { FormFeedback } from '../../components/FormFeedback.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { Pager } from '../../components/Pager.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { useStaffQuery } from '../../hooks/useStaffQuery.ts'
import { useSubmit } from '../../hooks/useSubmit.ts'
import { isUuid } from '../../lib/paging.ts'
import { canAssignSupport, canReplySupport, canUpdateSupport } from '../../lib/permissions.ts'
import {
  assignStaffTicket,
  getStaffTicket,
  listStaffTicketMessages,
  listTicketAssignees,
  replyToStaffTicket,
  setStaffTicketCategory,
  setStaffTicketPriority,
  setStaffTicketStatus,
} from '../../support/api.ts'
import type { StaffTicket, StaffTicketMessage } from '../../support/types.ts'

const MESSAGE_MAX = 10_000

export function SupportTicketDetailPage() {
  const { id = '' } = useParams()
  const valid = isUuid(id)
  return (
    <section className="staff-page">
      <PageMeta path={`/staff/support/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/support">Support queue</Link>
      </p>
      {valid ? <TicketDetail id={id} /> : <EmptyState title="Ticket not available" message="This ticket link is not valid." />}
    </section>
  )
}

function TicketDetail({ id }: { id: string }) {
  const { session } = useStaffAuth()
  const location = useLocation()
  const created = (location.state as { notice?: string } | null)?.notice ?? null
  const [version, setVersion] = useState(0)
  const [messagePage, setMessagePage] = useState(1)
  const ticket = useStaffQuery(`support-ticket:${id}:${version}`, () => getStaffTicket(id), () => false)
  const messages = useStaffQuery(
    `support-ticket-messages:${id}:${messagePage}:${version}`,
    () => listStaffTicketMessages(id, messagePage),
    (value) => value.data.length === 0,
  )
  const status = useSubmit()
  const refresh = (lastPage?: number) => {
    if (lastPage) setMessagePage(lastPage)
    setVersion((value) => value + 1)
  }

  if (ticket.status === 'loading' && !ticket.data) return <LoadingState label="Loading ticket" />
  if (ticket.status === 'error' || !ticket.data) {
    return <ErrorState message={ticket.error ?? 'This ticket is not available.'} onRetry={ticket.reload} />
  }
  const record = ticket.data
  const closed = record.status === 'CLOSED'

  const changeStatus = async (next: TicketStatus) => {
    const saved = await status.submit(
      () => setStaffTicketStatus(record.id, next),
      `${record.ticketNumber} is now ${ticketStatusLabel(next, 'staff').toLowerCase()}.`,
    )
    if (saved) refresh()
  }

  return (
    <>
      <h1>
        {record.ticketNumber} · {record.subject}
      </h1>
      <p className="staff-badges">
        <StatusBadge label={ticketStatusLabel(record.status, 'staff')} />
        <StatusBadge label={`${priorityLabel(record.priority)} priority`} />
      </p>
      {created ? (
        <p className="staff-success" role="status">
          {created}
        </p>
      ) : null}
      <dl className="staff-facts">
        <div>
          <dt>Organization</dt>
          <dd>{record.organizationName}</dd>
        </div>
        <div>
          <dt>Opened by</dt>
          <dd>
            {record.creator.name ?? 'Former user'} ({record.creator.type === 'CLIENT' ? 'client' : 'staff'})
          </dd>
        </div>
        <div>
          <dt>Assignee</dt>
          <dd>{record.assignee?.displayName ?? 'Unassigned'}</dd>
        </div>
        <div>
          <dt>Category</dt>
          <dd>{categoryLabel(record.category)}</dd>
        </div>
        <div>
          <dt>Opened</dt>
          <dd>
            <time dateTime={record.createdAt}>{formatDateTime(record.createdAt)}</time>
          </dd>
        </div>
        <div>
          <dt>Last message</dt>
          <dd>
            <time dateTime={record.lastMessageAt}>{formatDateTime(record.lastMessageAt)}</time>
          </dd>
        </div>
      </dl>

      <TicketStatusActions ticket={record} busy={status.busy} onChange={(next) => void changeStatus(next)} />
      <FormFeedback error={status.error} success={status.success} />

      {!closed && canAssignSupport(session) ? <AssignmentForm ticket={record} onSaved={refresh} /> : null}
      {!closed && canUpdateSupport(session) ? <TriageForm ticket={record} onSaved={refresh} /> : null}

      <h2>Conversation</h2>
      {messages.status === 'loading' && !messages.data ? <LoadingState label="Loading conversation" /> : null}
      {messages.status === 'error' ? (
        <ErrorState message={messages.error ?? 'Messages could not be loaded.'} onRetry={messages.reload} />
      ) : null}
      {messages.data && messages.data.data.length > 0 ? (
        <>
          <Timeline messages={messages.data.data} />
          <Pager meta={messages.data.meta} onPage={setMessagePage} label="Conversation" />
        </>
      ) : null}

      {closed ? (
        <p className="staff-meta">This ticket is closed. Closed tickets cannot receive replies.</p>
      ) : canReplySupport(session) ? (
        <ReplyForm
          ticket={record}
          onSent={(total) => refresh(Math.max(1, Math.ceil(total / (messages.data?.meta.limit ?? 50))))}
          total={messages.data?.meta.total ?? record.messageCount}
        />
      ) : (
        <p className="staff-meta">Your role can read this ticket but cannot reply.</p>
      )}
    </>
  )
}

function TicketStatusActions({
  ticket,
  busy,
  onChange,
}: {
  ticket: StaffTicket
  busy: boolean
  onChange: (status: TicketStatus) => void
}) {
  const [pending, setPending] = useState<TicketStatus | null>(null)
  if (ticket.allowedStatuses.length === 0) return null
  return (
    <div className="staff-status-actions">
      <h2 className="staff-subheading">Status</h2>
      <div className="staff-actions">
        {ticket.allowedStatuses.map((next) => (
          <button
            key={next}
            className={next === 'CLOSED' ? 'button button-small staff-button-secondary' : 'button button-small'}
            type="button"
            disabled={busy}
            onClick={() => (next === 'CLOSED' ? setPending(next) : onChange(next))}
          >
            {statusActionLabel(ticket.status, next, 'staff')}
          </button>
        ))}
      </div>
      <ConfirmDialog
        open={pending !== null}
        title={`Close ${ticket.ticketNumber}?`}
        message="Closed tickets are final: nobody can reply, and follow-ups need a new ticket."
        confirmLabel="Close ticket"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) onChange(pending)
          setPending(null)
        }}
      />
    </div>
  )
}

function AssignmentForm({ ticket, onSaved }: { ticket: StaffTicket; onSaved: () => void }) {
  const assignees = useStaffQuery(`support-assignees:${ticket.id}`, () => listTicketAssignees(ticket.id), () => false)
  const savedAssigneeId = ticket.assignee?.id ?? ''
  const [assigneeId, setAssigneeId] = useState(savedAssigneeId)
  const [syncedAssigneeId, setSyncedAssigneeId] = useState(savedAssigneeId)
  if (syncedAssigneeId !== savedAssigneeId) {
    setSyncedAssigneeId(savedAssigneeId)
    setAssigneeId(savedAssigneeId)
  }
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (assigneeId === (ticket.assignee?.id ?? '')) {
      form.fail('Choose a different assignee first.')
      return
    }
    const saved = await form.submit(
      () => assignStaffTicket(ticket.id, assigneeId || null),
      assigneeId ? 'Ticket assigned.' : 'Ticket unassigned.',
    )
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2 className="staff-subheading">Assignment</h2>
      <label htmlFor="support-assignee-select">Assignee</label>
      <select
        id="support-assignee-select"
        value={assigneeId}
        aria-describedby="support-assignee-hint"
        disabled={assignees.status !== 'ready'}
        onChange={(event) => setAssigneeId(event.target.value)}
      >
        <option value="">Unassigned</option>
        {(assignees.data ?? []).map((person) => (
          <option key={person.id} value={person.id}>
            {person.displayName}
          </option>
        ))}
      </select>
      <p id="support-assignee-hint" className="staff-meta">
        Only active staff in {ticket.organizationName} who can read support are listed.
      </p>
      {assignees.status === 'error' ? <p className="staff-inline-error">{assignees.error}</p> : null}
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy || assignees.status !== 'ready'}>
        {form.busy ? 'Saving…' : 'Save assignment'}
      </button>
    </form>
  )
}

function TriageForm({ ticket, onSaved }: { ticket: StaffTicket; onSaved: () => void }) {
  const [priority, setPriority] = useState<TicketPriority>(ticket.priority)
  const [category, setCategory] = useState<TicketCategory>(ticket.category)
  const savedTriage = `${ticket.priority}|${ticket.category}`
  const [syncedTriage, setSyncedTriage] = useState(savedTriage)
  if (syncedTriage !== savedTriage) {
    setSyncedTriage(savedTriage)
    setPriority(ticket.priority)
    setCategory(ticket.category)
  }
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (priority === ticket.priority && category === ticket.category) {
      form.fail('Nothing has changed.')
      return
    }
    const saved = await form.submit(async () => {
      if (priority !== ticket.priority) await setStaffTicketPriority(ticket.id, priority)
      if (category !== ticket.category) await setStaffTicketCategory(ticket.id, category)
    }, 'Triage saved.')
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2 className="staff-subheading">Triage</h2>
      <label htmlFor="support-priority-select">Priority</label>
      <select id="support-priority-select" value={priority} onChange={(event) => setPriority(event.target.value as TicketPriority)}>
        {TICKET_PRIORITIES.map((value) => (
          <option key={value} value={value}>
            {priorityLabel(value)}
          </option>
        ))}
      </select>
      <label htmlFor="support-category-select">Category</label>
      <select id="support-category-select" value={category} onChange={(event) => setCategory(event.target.value as TicketCategory)}>
        {TICKET_CATEGORIES.map((value) => (
          <option key={value} value={value}>
            {categoryLabel(value)}
          </option>
        ))}
      </select>
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Save triage'}
      </button>
    </form>
  )
}

function Timeline({ messages }: { messages: StaffTicketMessage[] }) {
  return (
    <ol className="staff-thread" aria-label="Ticket conversation, oldest first">
      {messages.map((message) => (
        <li key={message.id} className={message.senderType === 'STAFF' ? 'is-staff' : 'is-client'}>
          <p className="staff-thread-meta">
            <span>
              {message.senderName ?? 'Former user'} ({message.senderType === 'STAFF' ? 'staff' : 'client'})
            </span>
            <time dateTime={message.createdAt}>{formatDateTime(message.createdAt)}</time>
          </p>
          <p className="staff-text">{message.body}</p>
        </li>
      ))}
    </ol>
  )
}

function ReplyForm({ ticket, total, onSent }: { ticket: StaffTicket; total: number; onSent: (total: number) => void }) {
  const [body, setBody] = useState('')
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const trimmed = body.trim()
    if (!trimmed) {
      form.fail('Write a reply before sending.')
      return
    }
    const saved = await form.submit(() => replyToStaffTicket(ticket.id, trimmed), 'Reply sent. The client can see it in the portal.')
    if (saved) {
      setBody('')
      onSent(total + 1)
    }
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2 className="staff-subheading">Reply to client</h2>
      <label htmlFor="support-reply">Reply</label>
      <textarea
        id="support-reply"
        value={body}
        maxLength={MESSAGE_MAX}
        rows={6}
        aria-describedby="support-reply-hint"
        onChange={(event) => setBody(event.target.value)}
      />
      <p id="support-reply-hint" className="staff-meta">
        Clients see replies as coming from the support team. There are no internal notes on tickets.
      </p>
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Sending…' : 'Send reply'}
      </button>
    </form>
  )
}
