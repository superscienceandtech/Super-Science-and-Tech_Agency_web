import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchCompanies, fetchContacts, fetchLeadActivities, fetchLeads } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { activityTypeLabel, formatDate, leadStatusLabel } from '../lib/labels.ts'
import { canReadActivities, canReadCompanies, canReadContacts, canReadLeads } from '../lib/permissions.ts'
import type { Lead, LeadStatus } from '../types.ts'

const STATUSES: LeadStatus[] = ['NEW', 'CONTACTED', 'QUALIFIED', 'DISCOVERY', 'PROPOSAL', 'WON', 'LOST']

export function DashboardPage() {
  const { session } = useStaffAuth()
  const leadsAllowed = canReadLeads(session)
  const companiesAllowed = canReadCompanies(session)
  const contactsAllowed = canReadContacts(session)
  const activitiesAllowed = canReadActivities(session)

  const overview = useStaffQuery(
    'dashboard',
    async () => {
      const [leads, companies, contacts] = await Promise.all([
        leadsAllowed ? fetchLeads() : Promise.resolve(null),
        companiesAllowed ? fetchCompanies() : Promise.resolve(null),
        contactsAllowed ? fetchContacts() : Promise.resolve(null),
      ])
      const recentLeads = [...(leads ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5)
      const recentActivity = activitiesAllowed
        ? await Promise.all(
            recentLeads.slice(0, 3).map(async (lead) => {
              const activities = await fetchLeadActivities(lead.id)
              const latest = activities[activities.length - 1]
              return latest ? { lead, activity: latest } : null
            }),
          )
        : []
      return {
        leads,
        companies,
        contacts,
        recentLeads,
        recentActivity: recentActivity.filter((item) => item !== null),
      }
    },
    () => false,
  )

  const counts = overview.data?.leads
    ? STATUSES.map((status) => ({
        status,
        count: overview.data?.leads?.filter((lead) => lead.status === status).length ?? 0,
      }))
    : []

  return (
    <section className="staff-page">
      <PageMeta path="/staff" />
      <p className="staff-kicker">Dashboard</p>
      <h1>Operations overview</h1>
      <p className="staff-lede">Counts come from the CRM records this account is allowed to read. They are not estimates.</p>
      {overview.status === 'loading' ? <LoadingState label="Loading operations" /> : null}
      {overview.status === 'error' ? (
        <ErrorState message={overview.error ?? 'The dashboard could not be loaded.'} onRetry={overview.reload} />
      ) : null}
      {overview.data ? (
        <>
          <div className="staff-grid">
            <Metric title="Leads" value={overview.data.leads?.length} allowed={leadsAllowed} />
            <Metric title="Companies" value={overview.data.companies?.length} allowed={companiesAllowed} />
            <Metric title="Contacts" value={overview.data.contacts?.length} allowed={contactsAllowed} />
            <article className="staff-panel">
              <h2>Organizations</h2>
              <p className="staff-metric">{session?.organizations.length ?? 0}</p>
              <p>Active memberships on this account. Administrator does not add organizations by itself.</p>
            </article>
          </div>
          {leadsAllowed ? (
            <section>
              <h2>Leads by status</h2>
              <ul className="staff-status-list">
                {counts.map((item) => (
                  <li key={item.status}>
                    <StatusBadge label={leadStatusLabel(item.status)} /> {item.count}
                  </li>
                ))}
              </ul>
              <h2>Recently created leads</h2>
              {overview.data.recentLeads.length === 0 ? (
                <EmptyState title="No leads" message="No accessible leads are recorded yet." />
              ) : (
                <LeadList leads={overview.data.recentLeads} />
              )}
            </section>
          ) : null}
          {activitiesAllowed ? (
            <section>
              <h2>Latest activity on recent leads</h2>
              {overview.data.recentActivity.length === 0 ? (
                <EmptyState title="No activity" message="Recent accessible leads do not have activity records yet." />
              ) : (
                <ul className="staff-list">
                  {overview.data.recentActivity.map((item) => (
                    <li key={item.activity.id}>
                      <Link to={`/staff/leads/${item.lead.id}`}>
                        <strong>{item.lead.name}</strong>
                        <span>
                          {activityTypeLabel(item.activity.type)} · {formatDate(item.activity.createdAt)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </section>
  )
}

function Metric({ title, value, allowed }: { title: string; value: number | undefined; allowed: boolean }) {
  return (
    <article className="staff-panel">
      <h2>{title}</h2>
      {allowed ? <p className="staff-metric">{value ?? 0}</p> : <p>This account cannot read {title.toLowerCase()}.</p>}
    </article>
  )
}

function LeadList({ leads }: { leads: Lead[] }) {
  return (
    <ul className="staff-list">
      {leads.map((lead) => (
        <li key={lead.id}>
          <Link to={`/staff/leads/${lead.id}`}>
            <strong>{lead.name}</strong>
            <span>
              {leadStatusLabel(lead.status)} · {formatDate(lead.createdAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
