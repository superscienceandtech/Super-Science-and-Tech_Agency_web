import { Link, useParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchContact, fetchLeads } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { Pager } from '../components/Pager.tsx'
import { usePagedList } from '../hooks/usePagedList.ts'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { formatDate, leadStatusLabel, organizationLabel } from '../lib/labels.ts'
import { canReadLeads } from '../lib/permissions.ts'

export function ContactDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const contact = useStaffQuery(`contact:${id}`, () => fetchContact(id), () => false)
  const record = contact.data

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/contacts/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/contacts">Contacts</Link>
      </p>
      {contact.status === 'loading' ? <LoadingState label="Loading contact" /> : null}
      {contact.status === 'error' ? (
        <ErrorState message={contact.error ?? 'This contact is not available.'} onRetry={contact.reload} />
      ) : null}
      {record ? (
        <>
          <h1>
            {record.firstName} {record.lastName}
          </h1>
          <dl className="staff-facts">
            <div>
              <dt>Email</dt>
              <dd>{record.email}</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>{record.phone ?? 'No phone'}</dd>
            </div>
            <div>
              <dt>Job title</dt>
              <dd>{record.jobTitle ?? 'No job title'}</dd>
            </div>
            <div>
              <dt>Organization</dt>
              <dd>{organizationLabel(record.organizationId, session?.organizations ?? [])}</dd>
            </div>
            <div>
              <dt>Company</dt>
              <dd>
                {record.companyId && record.companyName ? (
                  <Link to={`/staff/companies/${record.companyId}`}>{record.companyName}</Link>
                ) : (
                  'No company is linked'
                )}
              </dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDate(record.createdAt)}</dd>
            </div>
          </dl>
          {record.notes ? <p className="staff-text">{record.notes}</p> : null}
          {canReadLeads(session) ? <ContactLeads contactId={record.id} /> : null}
        </>
      ) : null}
    </section>
  )
}

function ContactLeads({ contactId }: { contactId: string }) {
  const leads = usePagedList('contact-leads', { contactId }, fetchLeads)
  return (
    <>
      <h2>Leads</h2>
      {leads.status === 'loading' ? <LoadingState label="Loading leads" /> : null}
      {leads.status === 'error' ? <ErrorState message={leads.error ?? 'Leads could not be loaded.'} onRetry={leads.reload} /> : null}
      {leads.status === 'empty' ? <p>No leads are linked to this contact.</p> : null}
      {leads.status === 'ready' && leads.data ? (
        <>
          <ul className="staff-list">
            {leads.data.data.map((lead) => (
              <li key={lead.id}>
                <Link to={`/staff/leads/${lead.id}`}>
                  <strong>{lead.name}</strong>
                  <span>{leadStatusLabel(lead.status)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager meta={leads.data.meta} onPage={leads.setPage} label="Contact leads" />
        </>
      ) : null}
    </>
  )
}
