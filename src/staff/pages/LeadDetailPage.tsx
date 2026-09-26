import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import {
  assignLead,
  createLeadActivity,
  fetchContact,
  fetchLead,
  fetchLeadActivities,
  fetchLeadAssignees,
  updateLeadStatus,
} from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { FormFeedback } from '../components/FormFeedback.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { useSubmit } from '../hooks/useSubmit.ts'
import { activityTypeLabel, actorLabel, formatDate, leadStatusLabel, organizationLabel } from '../lib/labels.ts'
import {
  canAssignLeads,
  canCreateActivities,
  canReadActivities,
  canReadContacts,
  canUpdateLeads,
} from '../lib/permissions.ts'
import { activityCreatePayload, assignmentPayload, isStaffActivityType, LEAD_STATUSES } from '../lib/payloads.ts'
import type { Contact, Lead, LeadStatus } from '../types.ts'

export function LeadDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const lead = useStaffQuery(`lead:${id}`, () => fetchLead(id), () => false)
  const activities = useStaffQuery(
    `activities:${id}`,
    () => (canReadActivities(session) ? fetchLeadActivities(id) : Promise.resolve([])),
    (rows) => canReadActivities(session) && rows.length === 0,
  )
  const record = lead.data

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
          <dl className="staff-facts">
            <div>
              <dt>Organization</dt>
              <dd>{organizationLabel(record.organizationId, session?.organizations ?? [])}</dd>
            </div>
            <div>
              <dt>Assigned to</dt>
              <dd>{record.ownerName ?? 'Unassigned'}</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>{record.source}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDate(record.createdAt)}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{formatDate(record.updatedAt)}</dd>
            </div>
          </dl>
          <h2>Summary</h2>
          <p className="staff-text">{record.summary}</p>
          {record.qualificationNotes ? (
            <>
              <h2>Qualification notes</h2>
              <p className="staff-text">{record.qualificationNotes}</p>
            </>
          ) : null}
          <RelatedRecords lead={record} canReadContact={canReadContacts(session)} />
          {canAssignLeads(session) ? (
            <AssignmentForm key={`assignment:${record.id}`} lead={record} onSaved={lead.reload} />
          ) : null}
          {canUpdateLeads(session) ? (
            <StatusForm
              key={`status:${record.id}`}
              lead={record}
              onSaved={() => {
                lead.reload()
                activities.reload()
              }}
            />
          ) : (
            <p>You can read this lead. Status changes require update permission.</p>
          )}
          <h2>Activity</h2>
          {!canReadActivities(session) ? <p>You do not have permission to read activities.</p> : null}
          {canReadActivities(session) ? (
            <p>
              <Link to={`/staff/activities?leadId=${record.id}`}>Open this lead in the activity feed</Link>
            </p>
          ) : null}
          {activities.status === 'loading' ? <LoadingState label="Loading activity" /> : null}
          {activities.status === 'empty' ? <EmptyState title="No activity" message="This lead has no activity records." /> : null}
          {activities.status === 'error' ? (
            <ErrorState message={activities.error ?? 'Activity could not be loaded.'} onRetry={activities.reload} />
          ) : null}
          <ol className="staff-list">
            {(activities.data ?? []).map((activity) => (
              <li key={activity.id} className="staff-list-item">
                <strong>{activityTypeLabel(activity.type)}</strong>
                <span className="staff-meta">
                  {actorLabel(activity)} · <time dateTime={activity.createdAt}>{formatDate(activity.createdAt)}</time>
                </span>
                <p className="staff-text">{activity.description}</p>
              </li>
            ))}
          </ol>
          {canCreateActivities(session) ? <ActivityForm leadId={record.id} onSaved={activities.reload} /> : null}
        </>
      ) : null}
    </section>
  )
}

function RelatedRecords({ lead, canReadContact }: { lead: Lead; canReadContact: boolean }) {
  const contact = useStaffQuery<Contact | null>(
    `lead-contact:${lead.contactId ?? ''}`,
    () => (lead.contactId && canReadContact ? fetchContact(lead.contactId) : Promise.resolve(null)),
    () => false,
  )
  return (
    <>
      <h2>Related records</h2>
      <p>
        {lead.companyId && lead.companyName ? (
          <>
            Company <Link to={`/staff/companies/${lead.companyId}`}>{lead.companyName}</Link>
          </>
        ) : (
          'No company on this lead.'
        )}
      </p>
      <p>
        {contact.data ? (
          <>
            Contact{' '}
            <Link to={`/staff/contacts/${contact.data.id}`}>
              {contact.data.firstName} {contact.data.lastName}
            </Link>
          </>
        ) : lead.contactId ? (
          contact.status === 'error' ? 'The linked contact is not available.' : 'A contact is linked to this lead.'
        ) : (
          'No contact on this lead.'
        )}
      </p>
    </>
  )
}

function AssignmentForm({ lead, onSaved }: { lead: Lead; onSaved: () => void }) {
  const assignees = useStaffQuery(`assignees:${lead.id}`, () => fetchLeadAssignees(lead.id), () => false)
  const [ownerId, setOwnerId] = useState(lead.ownerId ?? '')
  const form = useSubmit()
  const candidates = assignees.data ?? []
  const currentMissing = lead.ownerId !== null && !candidates.some((candidate) => candidate.id === lead.ownerId)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const saved = await form.submit(() => assignLead(lead.id, assignmentPayload(ownerId).ownerId), 'Assignment saved.')
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>Assignment</h2>
      {assignees.status === 'loading' ? <LoadingState label="Loading assignable staff" /> : null}
      {assignees.status === 'error' ? (
        <ErrorState message={assignees.error ?? 'Assignable staff could not be loaded.'} onRetry={assignees.reload} />
      ) : null}
      <label htmlFor="lead-owner">Assigned to</label>
      <select id="lead-owner" value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
        <option value="">Unassigned</option>
        {currentMissing && lead.ownerId ? (
          <option value={lead.ownerId} disabled>
            {lead.ownerName ?? 'Current owner'} (no longer eligible)
          </option>
        ) : null}
        {candidates.map((candidate) => (
          <option key={candidate.id} value={candidate.id}>
            {candidate.displayName}
          </option>
        ))}
      </select>
      <p className="staff-meta">
        Only active staff who can read leads in this lead&apos;s organization are listed. The server checks this again.
      </p>
      <FormFeedback error={form.error} success={form.success} />
      <button
        className="button button-small"
        type="submit"
        disabled={form.busy || ownerId === (lead.ownerId ?? '')}
      >
        {form.busy ? 'Saving…' : 'Save assignment'}
      </button>
    </form>
  )
}

function StatusForm({ lead, onSaved }: { lead: Lead; onSaved: () => void }) {
  const [status, setStatus] = useState<LeadStatus>(lead.status)
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (status === lead.status) return
    const saved = await form.submit(() => updateLeadStatus(lead.id, status), 'Status saved.')
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>Update status</h2>
      <label htmlFor="lead-status">Status</label>
      <select id="lead-status" value={status} onChange={(event) => setStatus(event.target.value as LeadStatus)}>
        {LEAD_STATUSES.map((item) => (
          <option key={item} value={item}>
            {leadStatusLabel(item)}
          </option>
        ))}
      </select>
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy || status === lead.status}>
        {form.busy ? 'Saving…' : 'Save status'}
      </button>
    </form>
  )
}

function ActivityForm({ leadId, onSaved }: { leadId: string; onSaved: () => void }) {
  const [type, setType] = useState('NOTE')
  const [description, setDescription] = useState('')
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!isStaffActivityType(type)) return
    if (!description.trim()) {
      form.fail('Enter a description.')
      return
    }
    const saved = await form.submit(
      () => createLeadActivity(leadId, activityCreatePayload({ type, description })),
      'Activity added.',
    )
    if (saved) {
      setDescription('')
      setType('NOTE')
      onSaved()
    }
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>Add activity</h2>
      <label htmlFor="activity-type">Type</label>
      <select id="activity-type" value={type} onChange={(event) => setType(event.target.value)}>
        <option value="NOTE">Note</option>
        <option value="EMAIL">Email</option>
        <option value="CALL">Call</option>
        <option value="MEETING">Meeting</option>
      </select>
      <label htmlFor="activity-description">Description</label>
      <textarea
        id="activity-description"
        required
        maxLength={10000}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Add activity'}
      </button>
    </form>
  )
}
