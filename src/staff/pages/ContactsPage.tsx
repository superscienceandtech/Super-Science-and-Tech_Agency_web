import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { createContact, fetchCompany, fetchContacts } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { FormFeedback } from '../components/FormFeedback.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { OrganizationField } from '../components/OrganizationField.tsx'
import { Pager } from '../components/Pager.tsx'
import { usePagedList } from '../hooks/usePagedList.ts'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { useSubmit } from '../hooks/useSubmit.ts'
import { organizationLabel } from '../lib/labels.ts'
import { isUuid, STAFF_SEARCH_MAX } from '../lib/paging.ts'
import { organizationIdForCreate } from '../lib/payloads.ts'
import { canCreateContacts, canReadCompanies } from '../lib/permissions.ts'
import { useOrganizationScope } from '../scope/OrganizationScopeContext.ts'
import type { Company } from '../types.ts'

export function ContactsPage() {
  const { session } = useStaffAuth()
  const { organizationId: scope } = useOrganizationScope()
  const [params] = useSearchParams()
  const requestedCompany = params.get('companyId') ?? ''
  const companyId = isUuid(requestedCompany) ? requestedCompany : ''
  const organizations = session?.organizations ?? []
  const [draft, setDraft] = useState('')
  const [q, setQ] = useState('')
  const contacts = usePagedList('contacts', { q, companyId, organizationId: scope }, fetchContacts)
  const company = useStaffQuery<Company | null>(
    `contacts-company:${companyId}`,
    () => (companyId && canReadCompanies(session) ? fetchCompany(companyId) : Promise.resolve(null)),
    () => false,
  )

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [organizationId, setOrganizationId] = useState('')
  const form = useSubmit()

  const onCreate = async (event: FormEvent) => {
    event.preventDefault()
    const scopedOrganizationId = organizationIdForCreate(organizations, organizationId)
    const created = await form.submit(
      () =>
        createContact({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          ...(scopedOrganizationId ? { organizationId: scopedOrganizationId } : {}),
        }),
      'Contact created.',
    )
    if (created) {
      setFirstName('')
      setLastName('')
      setEmail('')
      setOrganizationId('')
      contacts.reload()
    }
  }

  return (
    <section className="staff-page">
      <PageMeta path="/staff/contacts" />
      <p className="staff-kicker">Contacts</p>
      <h1>Contacts</h1>
      {companyId ? (
        <p className="staff-meta">
          Showing contacts for {company.data ? company.data.name : 'one company'}.{' '}
          <Link to="/staff/contacts">Show all contacts</Link>
        </p>
      ) : null}
      <form
        className="staff-filters"
        role="search"
        aria-label="Filter contacts"
        onSubmit={(event) => {
          event.preventDefault()
          setQ(draft)
        }}
      >
        <div className="staff-filter-grid">
          <div>
            <label htmlFor="contact-search">Search name, email or company</label>
            <input
              id="contact-search"
              type="search"
              maxLength={STAFF_SEARCH_MAX}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
        </div>
        <div className="staff-actions">
          <button className="button button-small" type="submit">
            Search
          </button>
          <button
            className="button button-small staff-button-secondary"
            type="button"
            onClick={() => {
              setDraft('')
              setQ('')
            }}
          >
            Clear
          </button>
        </div>
      </form>
      {contacts.status === 'loading' ? <LoadingState label="Loading contacts" /> : null}
      {contacts.status === 'error' ? (
        <ErrorState message={contacts.error ?? 'Contacts could not be loaded.'} onRetry={contacts.reload} />
      ) : null}
      {contacts.status === 'empty' ? (
        <EmptyState title="No matching contacts" message="No accessible contact matches these filters." />
      ) : null}
      {contacts.status === 'ready' && contacts.data ? (
        <>
          <ul className="staff-list">
            {contacts.data.data.map((contact) => (
              <li key={contact.id}>
                <Link to={`/staff/contacts/${contact.id}`}>
                  <strong>
                    {contact.firstName} {contact.lastName}
                  </strong>
                  <span>
                    {contact.email}
                    {contact.companyName ? ` · ${contact.companyName}` : ''}
                  </span>
                  <span>{organizationLabel(contact.organizationId, organizations)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager meta={contacts.data.meta} onPage={contacts.setPage} label="Contacts" />
        </>
      ) : null}
      {canCreateContacts(session) ? (
        <form className="staff-form" onSubmit={(event) => void onCreate(event)}>
          <h2>New contact</h2>
          <label htmlFor="contact-first">First name</label>
          <input
            id="contact-first"
            required
            maxLength={120}
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
          />
          <label htmlFor="contact-last">Last name</label>
          <input id="contact-last" maxLength={120} value={lastName} onChange={(event) => setLastName(event.target.value)} />
          <label htmlFor="contact-email">Email</label>
          <input
            id="contact-email"
            type="email"
            required
            maxLength={320}
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <OrganizationField organizations={organizations} value={organizationId} onChange={setOrganizationId} />
          <FormFeedback error={form.error} success={form.success} />
          <button className="button button-small" type="submit" disabled={form.busy}>
            {form.busy ? 'Saving…' : 'Create contact'}
          </button>
        </form>
      ) : null}
    </section>
  )
}
