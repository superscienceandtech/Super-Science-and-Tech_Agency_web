import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import {
  categoryLabel,
  CLIENT_TICKET_PRIORITIES,
  priorityLabel,
  TICKET_CATEGORIES,
  type TicketCategory,
} from '../../../lib/supportFormat.ts'
import { useClientAuth } from '../../auth/ClientAuthContext.ts'
import { CommercialGate } from '../../commercial/components.tsx'
import { PortalApiError, userSafeError } from '../../lib/errors.ts'
import { MESSAGE_MAX_LENGTH, SUBJECT_MAX_LENGTH, validateMessageBody, validateSubject } from '../../lib/messageDraft.ts'
import { createClientTicket } from '../../support/api.ts'
import type { NewClientTicket } from '../../support/types.ts'

export function SupportNewPage() {
  return (
    <section className="portal-page">
      <PageMeta path="/portal/support/new" />
      <p className="portal-kicker">
        <Link to="/portal/support">Support</Link>
      </p>
      <h1>New support ticket</h1>
      <CommercialGate permission="portal.support.create" what="opening support tickets">
        <NewTicketForm />
      </CommercialGate>
    </section>
  )
}

type Errors = { subject?: string; message?: string; form?: string }

function NewTicketForm() {
  const navigate = useNavigate()
  const { handleUnauthorized } = useClientAuth()
  const [draft, setDraft] = useState<NewClientTicket>({ subject: '', category: 'GENERAL', priority: 'NORMAL', message: '' })
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const next: Errors = { subject: validateSubject(draft.subject), message: validateMessageBody(draft.message) }
    if (next.subject || next.message) {
      setErrors(next)
      document.getElementById(next.subject ? 'ticket-subject' : 'ticket-message')?.focus()
      return
    }
    setBusy(true)
    setErrors({})
    try {
      const ticket = await createClientTicket(draft)
      navigate(`/portal/support/${ticket.number}`, { state: { notice: `Ticket ${ticket.number} was created.` } })
    } catch (caught) {
      if (caught instanceof PortalApiError && caught.status === 401) {
        handleUnauthorized()
        return
      }
      setErrors({ form: userSafeError(caught) })
      setBusy(false)
    }
  }

  return (
    <form className="portal-composer portal-form" noValidate onSubmit={(event) => void onSubmit(event)}>
      <p className="portal-meta">
        Your agency sees the ticket with your name. Do not include passwords or payment card numbers.
      </p>
      <label htmlFor="ticket-subject">Subject</label>
      <input
        id="ticket-subject"
        value={draft.subject}
        maxLength={SUBJECT_MAX_LENGTH}
        aria-invalid={errors.subject ? true : undefined}
        aria-describedby={errors.subject ? 'ticket-subject-error' : undefined}
        onChange={(event) => setDraft({ ...draft, subject: event.target.value })}
      />
      {errors.subject ? (
        <p id="ticket-subject-error" className="portal-inline-error">
          {errors.subject}
        </p>
      ) : null}
      <div className="portal-form-row">
        <div>
          <label htmlFor="ticket-category">Category</label>
          <select
            id="ticket-category"
            value={draft.category}
            onChange={(event) => setDraft({ ...draft, category: event.target.value as TicketCategory })}
          >
            {TICKET_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {categoryLabel(category)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ticket-priority">Priority</label>
          <select
            id="ticket-priority"
            value={draft.priority}
            aria-describedby="ticket-priority-hint"
            onChange={(event) => setDraft({ ...draft, priority: event.target.value as NewClientTicket['priority'] })}
          >
            {CLIENT_TICKET_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priorityLabel(priority)}
              </option>
            ))}
          </select>
          <p id="ticket-priority-hint" className="portal-meta">
            Your agency may adjust the priority after review.
          </p>
        </div>
      </div>
      <label htmlFor="ticket-message">Describe what you need</label>
      <textarea
        id="ticket-message"
        value={draft.message}
        maxLength={MESSAGE_MAX_LENGTH}
        rows={8}
        aria-invalid={errors.message ? true : undefined}
        aria-describedby={errors.message ? 'ticket-message-error' : undefined}
        onChange={(event) => setDraft({ ...draft, message: event.target.value })}
      />
      {errors.message ? (
        <p id="ticket-message-error" className="portal-inline-error">
          {errors.message}
        </p>
      ) : null}
      {errors.form ? (
        <p className="portal-inline-error" role="alert">
          {errors.form}
        </p>
      ) : null}
      <div className="portal-actions">
        <button className="button" type="submit" disabled={busy}>
          {busy ? 'Creating…' : 'Create ticket'}
        </button>
        <Link className="portal-button-quiet" to="/portal/support">
          Cancel
        </Link>
      </div>
    </form>
  )
}
