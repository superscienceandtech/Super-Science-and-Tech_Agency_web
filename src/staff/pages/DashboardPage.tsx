import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchDashboardSummary } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { activityTypeLabel, actorLabel, formatDate, leadStatusLabel } from '../lib/labels.ts'
import { listKey, listQuery } from '../lib/paging.ts'
import { LEAD_STATUSES } from '../lib/payloads.ts'
import { canReadActivities, canReadLeads } from '../lib/permissions.ts'
import { scopeLabel } from '../lib/scope.ts'
import { useOrganizationScope } from '../scope/OrganizationScopeContext.ts'
import type { DashboardSummary } from '../types.ts'

export function DashboardPage() {
  const { session } = useStaffAuth()
  const { organizationId } = useOrganizationScope()
  const leadsAllowed = canReadLeads(session)
  const query = listQuery({ organizationId })
  const summary = useStaffQuery<DashboardSummary | null>(
    listKey('dashboard', query),
    () => (leadsAllowed ? fetchDashboardSummary(query) : Promise.resolve(null)),
    () => false,
  )
  const data = summary.data

  return (
    <section className="staff-page">
      <PageMeta path="/staff" />
      <p className="staff-kicker">Dashboard</p>
      <h1>Operations overview</h1>
      <p className="staff-lede">
        Counts come from the CRM records this account can read in the selected context:{' '}
        <strong>{scopeLabel(organizationId, session?.organizations ?? [])}</strong>. They are not estimates.
      </p>
      {!leadsAllowed ? <p>This account cannot read leads, so there is no CRM summary to show.</p> : null}
      {summary.status === 'loading' && leadsAllowed ? <LoadingState label="Loading operations" /> : null}
      {summary.status === 'error' ? (
        <ErrorState message={summary.error ?? 'The dashboard could not be loaded.'} onRetry={summary.reload} />
      ) : null}
      {data ? (
        <>
          <div className="staff-grid">
            <Metric title="Leads" value={data.leads.total} />
            <Metric title="Assigned" value={data.leads.assigned} />
            <Metric title="Unassigned" value={data.leads.unassigned} />
            <Metric title="Assigned to me" value={data.leads.mine} />
            <Metric title="Companies" value={data.companies} />
            <Metric title="Contacts" value={data.contacts} />
            <article className="staff-panel">
              <h2>Organizations</h2>
              <p className="staff-metric">{session?.organizations.length ?? 0}</p>
              <p>Active memberships on this account. The administrator role does not add organizations.</p>
            </article>
          </div>
          <section aria-labelledby="dashboard-status">
            <h2 id="dashboard-status">Leads by status</h2>
            <ul className="staff-status-list">
              {LEAD_STATUSES.map((status) => (
                <li key={status}>
                  <StatusBadge label={leadStatusLabel(status)} /> {data.leads.byStatus[status] ?? 0}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="dashboard-recent-leads">
            <h2 id="dashboard-recent-leads">Recently created leads</h2>
            {data.recentLeads.length === 0 ? (
              <EmptyState title="No leads" message="No accessible leads are recorded in this context." />
            ) : (
              <ul className="staff-list">
                {data.recentLeads.map((lead) => (
                  <li key={lead.id}>
                    <Link to={`/staff/leads/${lead.id}`}>
                      <strong>{lead.name}</strong>
                      <span>
                        {leadStatusLabel(lead.status)} · {lead.ownerName ? `Assigned to ${lead.ownerName}` : 'Unassigned'} ·{' '}
                        {formatDate(lead.createdAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {canReadActivities(session) && data.recentActivities ? (
            <section aria-labelledby="dashboard-recent-activity">
              <h2 id="dashboard-recent-activity">Recent activity</h2>
              {data.recentActivities.length === 0 ? (
                <EmptyState title="No activity" message="No accessible activity is recorded in this context." />
              ) : (
                <ul className="staff-list">
                  {data.recentActivities.map((item) => (
                    <li key={item.id}>
                      <Link to={`/staff/leads/${item.lead.id}`}>
                        <strong>
                          {activityTypeLabel(item.type)} · {item.lead.name}
                        </strong>
                        <span>
                          {actorLabel(item)} · {formatDate(item.createdAt)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <p>
                <Link to="/staff/activities">Open the activity feed</Link>
              </p>
            </section>
          ) : null}
        </>
      ) : null}
    </section>
  )
}

function Metric({ title, value }: { title: string; value: number | null }) {
  return (
    <article className="staff-panel">
      <h2>{title}</h2>
      {value === null ? <p>This account cannot read {title.toLowerCase()}.</p> : <p className="staff-metric">{value}</p>}
    </article>
  )
}
