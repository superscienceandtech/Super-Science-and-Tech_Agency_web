import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { createContact, fetchContacts } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { OrganizationField } from '../components/OrganizationField.tsx'
import { Pager } from '../components/Pager.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { userSafeError } from '../lib/errors.ts'
import { filterByText, paginate } from '../lib/paging.ts'
import { organizationIdForCreate } from '../lib/payloads.ts'
import { canCreateContacts } from '../lib/permissions.ts'

export function ContactsPage() {
  const { session } = useStaffAuth()
  const contacts = useStaffQuery('contacts', fetchContacts, (rows) => rows.length === 0)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [organizationId, setOrganizationId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const organizations = session?.organizations ?? []
  const view = paginate(
    filterByText(contacts.data ?? [], query, (contact) => `${contact.firstName} ${contact.lastName} ${contact.email}`),
    page,
  )

  const onCreate = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const scopedOrganizationId = organizationIdForCreate(organizations, organizationId)
      await createContact({
        firstName,
        lastName,
        email,
        ...(scopedOrganizationId ? { organizationId: scopedOrganizationId } : {}),
      })
      setFirstName('')
      setLastName('')
      setEmail('')
      contacts.reload()
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="staff-page">
      <PageMeta path="/staff/contacts" />
      <p className="staff-kicker">Contacts</p>
      <h1>Contacts</h1>
      {contacts.status === 'loading' ? <LoadingState label="Loading contacts" /> : null}
      {contacts.status === 'error' ? (
        <ErrorState message={contacts.error ?? 'Contacts could not be loaded.'} onRetry={contacts.reload} />
      ) : null}
      {contacts.status === 'empty' ? <EmptyState title="No contacts" message="No accessible contacts are recorded yet." /> : null}
      <label htmlFor="contact-filter">Filter loaded records</label>
      <input id="contact-filter" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} />
      <ul className="staff-list">
        {view.items.map((contact) => (
          <li key={contact.id}>
            <Link to={`/staff/contacts/${contact.id}`}>
              <strong>
                {contact.firstName} {contact.lastName}
              </strong>
              <span>{contact.email}</span>
            </Link>
          </li>
        ))}
      </ul>
      {view.total > 0 ? <Pager page={view.page} pages={view.pages} total={view.total} onPage={setPage} /> : null}
      {canCreateContacts(session) ? (
        <form className="staff-form" onSubmit={(event) => void onCreate(event)}>
          <h2>New contact</h2>
          <label htmlFor="contact-first">First name</label>
          <input id="contact-first" required value={firstName} onChange={(event) => setFirstName(event.target.value)} />
          <label htmlFor="contact-last">Last name</label>
          <input id="contact-last" value={lastName} onChange={(event) => setLastName(event.target.value)} />
          <label htmlFor="contact-email">Email</label>
          <input id="contact-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          <OrganizationField organizations={organizations} value={organizationId} onChange={setOrganizationId} />
          {error ? <p role="alert">{error}</p> : null}
          <button className="button button-small" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Create contact'}
          </button>
        </form>
      ) : null}
    </section>
  )
}
