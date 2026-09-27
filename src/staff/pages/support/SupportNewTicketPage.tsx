import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import {
  categoryLabel,
  priorityLabel,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  type TicketCategory,
  type TicketPriority,
} from '../../../lib/supportFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { FormFeedback } from '../../components/FormFeedback.tsx'
import { useSubmit } from '../../hooks/useSubmit.ts'
import { createStaffTicket } from '../../support/api.ts'

export function SupportNewTicketPage() {
  const { session } = useStaffAuth()
  const organizations = session?.organizations ?? []
  const navigate = useNavigate()
  const [organizationId, setOrganizationId] = useState(organizations.length === 1 ? organizations[0].id : '')
  const [subject, setSubject] = useState('')
  const [category, setCategory] = useState<TicketCategory>('GENERAL')
  const [priority, setPriority] = useState<TicketPriority>('NORMAL')
  const [message, setMessage] = useState('')
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!organizationId) return form.fail('Choose an organization.')
    if (!subject.trim()) return form.fail('Enter a subject.')
    if (!message.trim()) return form.fail('Write the first message.')
    let createdId = ''
    let createdNumber = ''
    const saved = await form.submit(async () => {
      const ticket = await createStaffTicket({ organizationId, subject, category, priority, message })
      createdId = ticket.id
      createdNumber = ticket.ticketNumber
    }, 'Ticket created.')
    if (saved && createdId) {
      navigate(`/staff/support/${createdId}`, { state: { notice: `Ticket ${createdNumber} was created.` } })
    }
  }

  return (
    <section className="staff-page">
      <PageMeta path="/staff/support/new" />
      <p className="staff-kicker">
        <Link to="/staff/support">Support queue</Link>
      </p>
      <h1>New support ticket</h1>
      {organizations.length === 0 ? (
        <EmptyState title="No organization membership" message="You can open tickets only for organizations you belong to." />
      ) : (
        <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
          <p className="staff-meta">Every eligible client in the organization is notified in their portal.</p>
          <label htmlFor="new-ticket-organization">Organization</label>
          <select id="new-ticket-organization" value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}>
            {organizations.length > 1 ? <option value="">Choose an organization</option> : null}
            {organizations.map((organization) => (
              <option key={organization.id} value={organization.id}>
                {organization.name}
              </option>
            ))}
          </select>
          <label htmlFor="new-ticket-subject">Subject</label>
          <input id="new-ticket-subject" maxLength={200} value={subject} onChange={(event) => setSubject(event.target.value)} />
          <label htmlFor="new-ticket-category">Category</label>
          <select id="new-ticket-category" value={category} onChange={(event) => setCategory(event.target.value as TicketCategory)}>
            {TICKET_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {categoryLabel(value)}
              </option>
            ))}
          </select>
          <label htmlFor="new-ticket-priority">Priority</label>
          <select id="new-ticket-priority" value={priority} onChange={(event) => setPriority(event.target.value as TicketPriority)}>
            {TICKET_PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {priorityLabel(value)}
              </option>
            ))}
          </select>
          <label htmlFor="new-ticket-message">First message</label>
          <textarea id="new-ticket-message" maxLength={10_000} rows={6} value={message} onChange={(event) => setMessage(event.target.value)} />
          <FormFeedback error={form.error} success={form.success} />
          <div className="staff-actions">
            <button className="button button-small" type="submit" disabled={form.busy}>
              {form.busy ? 'Creating…' : 'Create ticket'}
            </button>
            <Link className="button button-small staff-button-secondary" to="/staff/support">
              Cancel
            </Link>
          </div>
        </form>
      )}
    </section>
  )
}
