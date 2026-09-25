import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchLeads } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { formatDate, leadStatusLabel } from '../lib/labels.ts'
import { canReadLeads } from '../lib/permissions.ts'

export function ActivitiesPage() {
  const { session } = useStaffAuth()
  const leads = useStaffQuery('activity-leads', () => (canReadLeads(session) ? fetchLeads() : Promise.resolve([])), (rows) => rows.length === 0)
  const recent = [...(leads.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 20)

  return (
    <section className="staff-page">
      <PageMeta path="/staff/activities" />
      <p className="staff-kicker">Activities</p>
      <h1>Activities</h1>
      <p className="staff-lede">
        Activity records belong to a lead. There is no separate activity directory. Open a lead to read its timeline or add a note, email, call, or meeting.
      </p>
      {leads.status === 'loading' ? <LoadingState label="Loading leads" /> : null}
      {leads.status === 'error' ? <ErrorState message={leads.error ?? 'Leads could not be loaded.'} onRetry={leads.reload} /> : null}
      {leads.status === 'empty' ? <EmptyState title="No leads" message="There is no accessible lead to attach activity to." /> : null}
      <ul className="staff-list">
        {recent.map((lead) => (
          <li key={lead.id}>
            <Link to={`/staff/leads/${lead.id}`}>
              <strong>{lead.name}</strong>
              <span>
                {leadStatusLabel(lead.status)} · Updated {formatDate(lead.updatedAt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
