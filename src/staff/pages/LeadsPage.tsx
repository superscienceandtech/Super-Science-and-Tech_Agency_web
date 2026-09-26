import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { createLead, fetchLeads } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { FormFeedback } from '../components/FormFeedback.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { OrganizationField } from '../components/OrganizationField.tsx'
import { Pager } from '../components/Pager.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { usePagedList } from '../hooks/usePagedList.ts'
import { useSubmit } from '../hooks/useSubmit.ts'
import { formatDate, leadStatusLabel, organizationLabel } from '../lib/labels.ts'
import { STAFF_SEARCH_MAX } from '../lib/paging.ts'
import { LEAD_STATUSES, organizationIdForCreate } from '../lib/payloads.ts'
import { canCreateLeads } from '../lib/permissions.ts'
import { useOrganizationScope } from '../scope/OrganizationScopeContext.ts'

type LeadFilters = { q: string; status: string; owner: string; createdFrom: string; createdTo: string }
const EMPTY_FILTERS: LeadFilters = { q: '', status: '', owner: '', createdFrom: '', createdTo: '' }

export function LeadsPage() {
  const { session } = useStaffAuth()
  const { organizationId: scope } = useOrganizationScope()
  const organizations = session?.organizations ?? []
  const [draft, setDraft] = useState<LeadFilters>(EMPTY_FILTERS)
  const [filters, setFilters] = useState<LeadFilters>(EMPTY_FILTERS)
  const [filterError, setFilterError] = useState<string | null>(null)
  const leads = usePagedList('leads', { ...filters, organizationId: scope }, fetchLeads)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [summary, setSummary] = useState('')
  const [organizationId, setOrganizationId] = useState('')
  const form = useSubmit()

  const applyFilters = (event: FormEvent) => {
    event.preventDefault()
    if (draft.createdFrom && draft.createdTo && draft.createdFrom > draft.createdTo) {
      setFilterError('The start date must be on or before the end date.')
      return
    }
    setFilterError(null)
    setFilters(draft)
  }

  const resetFilters = () => {
    setFilterError(null)
    setDraft(EMPTY_FILTERS)
    setFilters(EMPTY_FILTERS)
  }

  const onCreate = async (event: FormEvent) => {
    event.preventDefault()
    const scopedOrganizationId = organizationIdForCreate(organizations, organizationId)
    const created = await form.submit(
      () =>
        createLead({
          name: name.trim(),
          email: email.trim(),
          summary: summary.trim(),
          ...(scopedOrganizationId ? { organizationId: scopedOrganizationId } : {}),
        }),
      'Lead created.',
    )
    if (created) {
      setName('')
      setEmail('')
      setSummary('')
      setOrganizationId('')
      leads.reload()
    }
  }

  return (
    <section className="staff-page">
      <PageMeta path="/staff/leads" />
      <p className="staff-kicker">Leads</p>
      <h1>Leads</h1>
      <p className="staff-lede">Search and filters run on the server against the leads your account can access.</p>
      <form className="staff-filters" role="search" aria-label="Filter leads" onSubmit={applyFilters}>
        <div className="staff-filter-grid">
          <div>
            <label htmlFor="lead-search">Search name, email or company</label>
            <input
              id="lead-search"
              type="search"
              maxLength={STAFF_SEARCH_MAX}
              value={draft.q}
              onChange={(event) => setDraft({ ...draft, q: event.target.value })}
            />
          </div>
          <div>
            <label htmlFor="lead-status-filter">Status</label>
            <select
              id="lead-status-filter"
              value={draft.status}
              onChange={(event) => setDraft({ ...draft, status: event.target.value })}
            >
              <option value="">All statuses</option>
              {LEAD_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {leadStatusLabel(item)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lead-owner-filter">Owner</label>
            <select id="lead-owner-filter" value={draft.owner} onChange={(event) => setDraft({ ...draft, owner: event.target.value })}>
              <option value="">Anyone</option>
              <option value="me">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
            </select>
          </div>
          <div>
            <label htmlFor="lead-from">Created from</label>
            <input
              id="lead-from"
              type="date"
              value={draft.createdFrom}
              onChange={(event) => setDraft({ ...draft, createdFrom: event.target.value })}
            />
          </div>
          <div>
            <label htmlFor="lead-to">Created to</label>
            <input
              id="lead-to"
              type="date"
              value={draft.createdTo}
              onChange={(event) => setDraft({ ...draft, createdTo: event.target.value })}
            />
          </div>
        </div>
        {filterError ? (
          <p className="staff-inline-error" role="alert">
            {filterError}
          </p>
        ) : null}
        <div className="staff-actions">
          <button className="button button-small" type="submit">
            Apply filters
          </button>
          <button className="button button-small staff-button-secondary" type="button" onClick={resetFilters}>
            Clear
          </button>
        </div>
      </form>
      {leads.status === 'loading' ? <LoadingState label="Loading leads" /> : null}
      {leads.status === 'error' ? <ErrorState message={leads.error ?? 'Leads could not be loaded.'} onRetry={leads.reload} /> : null}
      {leads.status === 'empty' ? (
        <EmptyState title="No matching leads" message="No accessible lead matches these filters." />
      ) : null}
      {leads.status === 'ready' && leads.data ? (
        <>
          <ul className="staff-list">
            {leads.data.data.map((lead) => (
              <li key={lead.id}>
                <Link to={`/staff/leads/${lead.id}`}>
                  <strong>{lead.name}</strong>
                  <span>
                    {lead.email}
                    {lead.companyName ? ` · ${lead.companyName}` : ''}
                  </span>
                  <span>
                    <StatusBadge label={leadStatusLabel(lead.status)} /> {organizationLabel(lead.organizationId, organizations)} ·{' '}
                    {lead.ownerName ? `Assigned to ${lead.ownerName}` : 'Unassigned'} · {formatDate(lead.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager meta={leads.data.meta} onPage={leads.setPage} label="Leads" />
        </>
      ) : null}
      {canCreateLeads(session) ? (
        <form className="staff-form" onSubmit={(event) => void onCreate(event)}>
          <h2>New lead</h2>
          <label htmlFor="lead-name">Name</label>
          <input id="lead-name" required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
          <label htmlFor="lead-email">Email</label>
          <input
            id="lead-email"
            type="email"
            required
            maxLength={320}
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="lead-summary">Summary</label>
          <textarea
            id="lead-summary"
            required
            maxLength={20000}
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
          />
          <OrganizationField organizations={organizations} value={organizationId} onChange={setOrganizationId} />
          <FormFeedback error={form.error} success={form.success} />
          <button className="button button-small" type="submit" disabled={form.busy}>
            {form.busy ? 'Saving…' : 'Create lead'}
          </button>
        </form>
      ) : null}
    </section>
  )
}
