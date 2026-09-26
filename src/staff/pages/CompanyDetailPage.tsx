import { Link, useParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchCompany, fetchContacts, fetchLeads } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { Pager } from '../components/Pager.tsx'
import { usePagedList } from '../hooks/usePagedList.ts'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { formatDate, leadStatusLabel, organizationLabel } from '../lib/labels.ts'
import { canReadContacts, canReadLeads } from '../lib/permissions.ts'
import type { Company } from '../types.ts'

export function CompanyDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const company = useStaffQuery(`company:${id}`, () => fetchCompany(id), () => false)
  const record = company.data

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/companies/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/companies">Companies</Link>
      </p>
      {company.status === 'loading' ? <LoadingState label="Loading company" /> : null}
      {company.status === 'error' ? (
        <ErrorState message={company.error ?? 'This company is not available.'} onRetry={company.reload} />
      ) : null}
      {record ? (
        <>
          <h1>{record.name}</h1>
          <dl className="staff-facts">
            <div>
              <dt>Organization</dt>
              <dd>{organizationLabel(record.organizationId, session?.organizations ?? [])}</dd>
            </div>
            <div>
              <dt>Details</dt>
              <dd>{[record.industry, record.size, record.country].filter(Boolean).join(' · ') || 'No additional details'}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDate(record.createdAt)}</dd>
            </div>
          </dl>
          {record.website ? <p>{record.website}</p> : null}
          {record.notes ? <p className="staff-text">{record.notes}</p> : null}
          {canReadContacts(session) ? <CompanyContacts company={record} /> : null}
          {canReadLeads(session) ? <CompanyLeads company={record} /> : null}
        </>
      ) : null}
    </section>
  )
}

function CompanyContacts({ company }: { company: Company }) {
  const contacts = usePagedList('company-contacts', { companyId: company.id }, fetchContacts)
  return (
    <>
      <h2>Contacts</h2>
      <p>
        <Link to={`/staff/contacts?companyId=${company.id}`}>Search this company&apos;s contacts</Link>
      </p>
      {contacts.status === 'loading' ? <LoadingState label="Loading contacts" /> : null}
      {contacts.status === 'error' ? (
        <ErrorState message={contacts.error ?? 'Contacts could not be loaded.'} onRetry={contacts.reload} />
      ) : null}
      {contacts.status === 'empty' ? <p>No contacts are linked to this company.</p> : null}
      {contacts.status === 'ready' && contacts.data ? (
        <>
          <ul className="staff-list">
            {contacts.data.data.map((contact) => (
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
          <Pager meta={contacts.data.meta} onPage={contacts.setPage} label="Company contacts" />
        </>
      ) : null}
    </>
  )
}

function CompanyLeads({ company }: { company: Company }) {
  const leads = usePagedList('company-leads', { companyId: company.id }, fetchLeads)
  return (
    <>
      <h2>Leads</h2>
      {leads.status === 'loading' ? <LoadingState label="Loading leads" /> : null}
      {leads.status === 'error' ? <ErrorState message={leads.error ?? 'Leads could not be loaded.'} onRetry={leads.reload} /> : null}
      {leads.status === 'empty' ? <p>No leads are linked to this company.</p> : null}
      {leads.status === 'ready' && leads.data ? (
        <>
          <ul className="staff-list">
            {leads.data.data.map((lead) => (
              <li key={lead.id}>
                <Link to={`/staff/leads/${lead.id}`}>
                  <strong>{lead.name}</strong>
                  <span>
                    {leadStatusLabel(lead.status)} · {lead.ownerName ? `Assigned to ${lead.ownerName}` : 'Unassigned'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager meta={leads.data.meta} onPage={leads.setPage} label="Company leads" />
        </>
      ) : null}
    </>
  )
}
