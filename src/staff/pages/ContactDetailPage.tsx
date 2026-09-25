import { Link, useParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchCompanies, fetchContacts, fetchLeads } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { organizationLabel } from '../lib/labels.ts'
import { canReadCompanies, canReadLeads } from '../lib/permissions.ts'

export function ContactDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const contacts = useStaffQuery('contact-detail', fetchContacts, () => false)
  const companies = useStaffQuery('contact-companies', () => (canReadCompanies(session) ? fetchCompanies() : Promise.resolve([])), () => false)
  const leads = useStaffQuery('contact-leads', () => (canReadLeads(session) ? fetchLeads() : Promise.resolve([])), () => false)
  const contact = contacts.data?.find((item) => item.id === id)
  const company = companies.data?.find((item) => item.id === contact?.companyId)
  const relatedLeads = (leads.data ?? []).filter((lead) => lead.contactId === id)

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/contacts/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/contacts">Contacts</Link>
      </p>
      {contacts.status === 'loading' ? <LoadingState label="Loading contact" /> : null}
      {contacts.status === 'error' ? (
        <ErrorState message={contacts.error ?? 'Contacts could not be loaded.'} onRetry={contacts.reload} />
      ) : null}
      {contacts.data && !contact ? <EmptyState title="Not available" message="That contact is not in your accessible records." /> : null}
      {contact ? (
        <>
          <h1>
            {contact.firstName} {contact.lastName}
          </h1>
          <p>{contact.email}</p>
          <p>{contact.phone ?? 'No phone'}</p>
          <p>{contact.jobTitle ?? 'No job title'}</p>
          <p>{organizationLabel(contact.organizationId, session?.organizations ?? [])}</p>
          {company ? (
            <p>
              Company <Link to={`/staff/companies/${company.id}`}>{company.name}</Link>
            </p>
          ) : (
            <p>No company is linked.</p>
          )}
          {contact.notes ? <p className="staff-text">{contact.notes}</p> : null}
          {canReadLeads(session) ? (
            <>
              <h2>Leads</h2>
              {relatedLeads.length === 0 ? <p>No leads are linked to this contact.</p> : null}
              <ul className="staff-list">
                {relatedLeads.map((lead) => (
                  <li key={lead.id}>
                    <Link to={`/staff/leads/${lead.id}`}>
                      {lead.name} · {lead.status}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
