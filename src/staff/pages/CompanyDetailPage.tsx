import { Link, useParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchCompanies, fetchContacts, fetchLeads } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { organizationLabel } from '../lib/labels.ts'
import { canReadContacts, canReadLeads } from '../lib/permissions.ts'

export function CompanyDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const companies = useStaffQuery('company-detail', fetchCompanies, () => false)
  const contacts = useStaffQuery('company-contacts', () => (canReadContacts(session) ? fetchContacts() : Promise.resolve([])), () => false)
  const leads = useStaffQuery('company-leads', () => (canReadLeads(session) ? fetchLeads() : Promise.resolve([])), () => false)
  const company = companies.data?.find((item) => item.id === id)
  const relatedContacts = (contacts.data ?? []).filter((contact) => contact.companyId === id)
  const relatedLeads = (leads.data ?? []).filter((lead) => lead.companyId === id)

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/companies/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/companies">Companies</Link>
      </p>
      {companies.status === 'loading' ? <LoadingState label="Loading company" /> : null}
      {companies.status === 'error' ? (
        <ErrorState message={companies.error ?? 'Companies could not be loaded.'} onRetry={companies.reload} />
      ) : null}
      {companies.data && !company ? <EmptyState title="Not available" message="That company is not in your accessible records." /> : null}
      {company ? (
        <>
          <h1>{company.name}</h1>
          <p>{organizationLabel(company.organizationId, session?.organizations ?? [])}</p>
          <p>{[company.industry, company.size, company.country].filter(Boolean).join(' · ') || 'No additional company details.'}</p>
          {company.website ? <p>{company.website}</p> : null}
          {company.notes ? <p className="staff-text">{company.notes}</p> : null}
          {canReadContacts(session) ? (
            <>
              <h2>Contacts</h2>
              {relatedContacts.length === 0 ? <p>No contacts are linked to this company.</p> : null}
              <ul className="staff-list">
                {relatedContacts.map((contact) => (
                  <li key={contact.id}>
                    <Link to={`/staff/contacts/${contact.id}`}>
                      {contact.firstName} {contact.lastName} · {contact.email}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {canReadLeads(session) ? (
            <>
              <h2>Leads</h2>
              {relatedLeads.length === 0 ? <p>No leads are linked to this company.</p> : null}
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
