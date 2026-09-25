import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { createLead, fetchLeads } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { OrganizationField } from '../components/OrganizationField.tsx'
import { Pager } from '../components/Pager.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { formatDate, leadStatusLabel, organizationLabel } from '../lib/labels.ts'
import { filterByText, paginate } from '../lib/paging.ts'
import { organizationIdForCreate } from '../lib/payloads.ts'
import { canCreateLeads } from '../lib/permissions.ts'
import { userSafeError } from '../lib/errors.ts'

export function LeadsPage() {
  const { session } = useStaffAuth()
  const leads = useStaffQuery('leads', fetchLeads, (rows) => rows.length === 0)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [summary, setSummary] = useState('')
  const [organizationId, setOrganizationId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const organizations = session?.organizations ?? []

  const filtered = filterByText(leads.data ?? [], `${query} ${status}`, (lead) =>
    [lead.name, lead.email, lead.status, lead.source].join(' '),
  ).filter((lead) => (status ? lead.status === status : true))
  const view = paginate(filtered, page)

  const onCreate = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const scopedOrganizationId = organizationIdForCreate(organizations, organizationId)
      await createLead({
        name,
        email,
        summary,
        ...(scopedOrganizationId ? { organizationId: scopedOrganizationId } : {}),
      })
      setName('')
      setEmail('')
      setSummary('')
      leads.reload()
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="staff-page">
      <PageMeta path="/staff/leads" />
      <p className="staff-kicker">Leads</p>
      <h1>Leads</h1>
      <p className="staff-lede">The list is the set your account can access, including unassigned intake.</p>
      <div className="staff-filters">
        <label htmlFor="lead-filter">Filter loaded records</label>
        <input id="lead-filter" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} />
        <label htmlFor="lead-status-filter">Status</label>
        <select id="lead-status-filter" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
          <option value="">All statuses</option>
          {['NEW', 'CONTACTED', 'QUALIFIED', 'DISCOVERY', 'PROPOSAL', 'WON', 'LOST'].map((item) => (
            <option key={item} value={item}>
              {leadStatusLabel(item as 'NEW')}
            </option>
          ))}
        </select>
      </div>
      {leads.status === 'loading' ? <LoadingState label="Loading leads" /> : null}
      {leads.status === 'error' ? <ErrorState message={leads.error ?? 'Leads could not be loaded.'} onRetry={leads.reload} /> : null}
      {leads.status === 'empty' ? <EmptyState title="No leads" message="No accessible leads are recorded yet." /> : null}
      {leads.status === 'ready' && view.total === 0 ? (
        <EmptyState title="No matching leads" message="No loaded lead matches this filter." />
      ) : null}
      {view.total > 0 ? (
        <>
          <ul className="staff-list">
            {view.items.map((lead) => (
              <li key={lead.id}>
                <Link to={`/staff/leads/${lead.id}`}>
                  <strong>{lead.name}</strong>
                  <span>{lead.email}</span>
                  <span>
                    <StatusBadge label={leadStatusLabel(lead.status)} /> {organizationLabel(lead.organizationId, organizations)} ·{' '}
                    {formatDate(lead.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager page={view.page} pages={view.pages} total={view.total} onPage={setPage} />
        </>
      ) : null}
      {canCreateLeads(session) ? (
        <form className="staff-form" onSubmit={(event) => void onCreate(event)}>
          <h2>New lead</h2>
          <label htmlFor="lead-name">Name</label>
          <input id="lead-name" required value={name} onChange={(event) => setName(event.target.value)} />
          <label htmlFor="lead-email">Email</label>
          <input id="lead-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          <label htmlFor="lead-summary">Summary</label>
          <textarea id="lead-summary" required value={summary} onChange={(event) => setSummary(event.target.value)} />
          <OrganizationField organizations={organizations} value={organizationId} onChange={setOrganizationId} />
          {error ? <p role="alert">{error}</p> : null}
          <button className="button button-small" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Create lead'}
          </button>
        </form>
      ) : null}
    </section>
  )
}

