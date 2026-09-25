import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { createLeadActivity, fetchCompanies, fetchContacts, fetchLead, fetchLeadActivities, updateLeadStatus } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { activityTypeLabel, formatDate, leadStatusLabel, organizationLabel } from '../lib/labels.ts'
import { canCreateActivities, canReadActivities, canReadCompanies, canReadContacts, canUpdateLeads } from '../lib/permissions.ts'
import { activityCreatePayload, isStaffActivityType } from '../lib/payloads.ts'
import { userSafeError } from '../lib/errors.ts'
import type { LeadStatus } from '../types.ts'

export function LeadDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const lead = useStaffQuery(`lead:${id}`, () => fetchLead(id), () => false)
  const activities = useStaffQuery(
    `activities:${id}`,
    () => (canReadActivities(session) ? fetchLeadActivities(id) : Promise.resolve([])),
    (rows) => canReadActivities(session) && rows.length === 0,
  )
  const companies = useStaffQuery('companies-for-lead', () => (canReadCompanies(session) ? fetchCompanies() : Promise.resolve([])), () => false)
  const contacts = useStaffQuery('contacts-for-lead', () => (canReadContacts(session) ? fetchContacts() : Promise.resolve([])), () => false)
  const [status, setStatus] = useState<LeadStatus | ''>('')
  const [type, setType] = useState('NOTE')
  const [description, setDescription] = useState('')
  const [statusBusy, setStatusBusy] = useState(false)
  const [activityBusy, setActivityBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const record = lead.data
  const company = companies.data?.find((item) => item.id === record?.companyId)
  const contact = contacts.data?.find((item) => item.id === record?.contactId)

  const onStatus = async (event: FormEvent) => {
    event.preventDefault()
    if (!record || !status || statusBusy) return
    setStatusBusy(true)
    setError(null)
    try {
      await updateLeadStatus(record.id, status)
      lead.reload()
      activities.reload()
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setStatusBusy(false)
    }
  }

  const onActivity = async (event: FormEvent) => {
    event.preventDefault()
    if (!record || activityBusy || !isStaffActivityType(type)) return
    setActivityBusy(true)
    setError(null)
    try {
      await createLeadActivity(record.id, activityCreatePayload({ type, description }))
      setDescription('')
      activities.reload()
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setActivityBusy(false)
    }
  }

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/leads/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/leads">Leads</Link>
      </p>
      {lead.status === 'loading' ? <LoadingState label="Loading lead" /> : null}
      {lead.status === 'error' ? <ErrorState message={lead.error ?? 'This lead is not available.'} onRetry={lead.reload} /> : null}
      {record ? (
        <>
          <h1>{record.name}</h1>
          <p>
            <StatusBadge label={leadStatusLabel(record.status)} /> {record.email}
            {record.phone ? ` · ${record.phone}` : ''}
          </p>
          <p>{organizationLabel(record.organizationId, session?.organizations ?? [])}</p>
          <p>Source {record.source} · Created {formatDate(record.createdAt)} · Updated {formatDate(record.updatedAt)}</p>
          <h2>Summary</h2>
          <p className="staff-text">{record.summary}</p>
          {record.qualificationNotes ? (
            <>
              <h2>Qualification notes</h2>
              <p className="staff-text">{record.qualificationNotes}</p>
            </>
          ) : null}
          <h2>Related records</h2>
          <p>{company ? <Link to={`/staff/companies/${company.id}`}>{company.name}</Link> : 'No company on this lead.'}</p>
          <p>
            {contact ? (
              <Link to={`/staff/contacts/${contact.id}`}>
                {contact.firstName} {contact.lastName}
              </Link>
            ) : (
              'No contact on this lead.'
            )}
          </p>
          {canUpdateLeads(session) ? (
            <form className="staff-form" onSubmit={(event) => void onStatus(event)}>
              <h2>Update status</h2>
              <label htmlFor="lead-status">Status</label>
              <select id="lead-status" value={status || record.status} onChange={(event) => setStatus(event.target.value as LeadStatus)}>
                {(['NEW', 'CONTACTED', 'QUALIFIED', 'DISCOVERY', 'PROPOSAL', 'WON', 'LOST'] as LeadStatus[]).map((item) => (
                  <option key={item} value={item}>
                    {leadStatusLabel(item)}
                  </option>
                ))}
              </select>
              <button className="button button-small" type="submit" disabled={statusBusy}>
                {statusBusy ? 'Saving…' : 'Save status'}
              </button>
            </form>
          ) : (
            <p>You can read this lead. Status changes require update permission.</p>
          )}
          <h2>Activity</h2>
          {!canReadActivities(session) ? <p>You do not have permission to read activities.</p> : null}
          {activities.status === 'loading' ? <LoadingState label="Loading activity" /> : null}
          {activities.status === 'empty' ? <EmptyState title="No activity" message="This lead has no activity records." /> : null}
          {activities.status === 'error' ? (
            <ErrorState message={activities.error ?? 'Activity could not be loaded.'} onRetry={activities.reload} />
          ) : null}
          <ol className="staff-list">
            {(activities.data ?? []).map((activity) => (
              <li key={activity.id}>
                <strong>{activityTypeLabel(activity.type)}</strong>
                <span>{formatDate(activity.createdAt)}</span>
                <p className="staff-text">{activity.description}</p>
              </li>
            ))}
          </ol>
          {canCreateActivities(session) ? (
            <form className="staff-form" onSubmit={(event) => void onActivity(event)}>
              <h2>Add activity</h2>
              <label htmlFor="activity-type">Type</label>
              <select id="activity-type" value={type} onChange={(event) => setType(event.target.value)}>
                <option value="NOTE">Note</option>
                <option value="EMAIL">Email</option>
                <option value="CALL">Call</option>
                <option value="MEETING">Meeting</option>
              </select>
              <label htmlFor="activity-description">Description</label>
              <textarea id="activity-description" required value={description} onChange={(event) => setDescription(event.target.value)} />
              <button className="button button-small" type="submit" disabled={activityBusy}>
                {activityBusy ? 'Saving…' : 'Add activity'}
              </button>
            </form>
          ) : null}
          {error ? <p role="alert">{error}</p> : null}
        </>
      ) : null}
    </section>
  )
}
