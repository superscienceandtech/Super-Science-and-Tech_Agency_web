import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { createCompany, fetchCompanies } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { FormFeedback } from '../components/FormFeedback.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { OrganizationField } from '../components/OrganizationField.tsx'
import { Pager } from '../components/Pager.tsx'
import { usePagedList } from '../hooks/usePagedList.ts'
import { useSubmit } from '../hooks/useSubmit.ts'
import { formatDate, organizationLabel } from '../lib/labels.ts'
import { STAFF_SEARCH_MAX } from '../lib/paging.ts'
import { organizationIdForCreate } from '../lib/payloads.ts'
import { canCreateCompanies } from '../lib/permissions.ts'
import { useOrganizationScope } from '../scope/OrganizationScopeContext.ts'

type CompanyFilters = { q: string; createdFrom: string; createdTo: string }
const EMPTY_FILTERS: CompanyFilters = { q: '', createdFrom: '', createdTo: '' }

export function CompaniesPage() {
  const { session } = useStaffAuth()
  const { organizationId: scope } = useOrganizationScope()
  const organizations = session?.organizations ?? []
  const [draft, setDraft] = useState<CompanyFilters>(EMPTY_FILTERS)
  const [filters, setFilters] = useState<CompanyFilters>(EMPTY_FILTERS)
  const [filterError, setFilterError] = useState<string | null>(null)
  const companies = usePagedList('companies', { ...filters, organizationId: scope }, fetchCompanies)
  const [name, setName] = useState('')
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

  const onCreate = async (event: FormEvent) => {
    event.preventDefault()
    const scopedOrganizationId = organizationIdForCreate(organizations, organizationId)
    const created = await form.submit(
      () => createCompany({ name: name.trim(), ...(scopedOrganizationId ? { organizationId: scopedOrganizationId } : {}) }),
      'Company created.',
    )
    if (created) {
      setName('')
      setOrganizationId('')
      companies.reload()
    }
  }

  return (
    <section className="staff-page">
      <PageMeta path="/staff/companies" />
      <p className="staff-kicker">Companies</p>
      <h1>Companies</h1>
      <form className="staff-filters" role="search" aria-label="Filter companies" onSubmit={applyFilters}>
        <div className="staff-filter-grid">
          <div>
            <label htmlFor="company-search">Search company name</label>
            <input
              id="company-search"
              type="search"
              maxLength={STAFF_SEARCH_MAX}
              value={draft.q}
              onChange={(event) => setDraft({ ...draft, q: event.target.value })}
            />
          </div>
          <div>
            <label htmlFor="company-from">Created from</label>
            <input
              id="company-from"
              type="date"
              value={draft.createdFrom}
              onChange={(event) => setDraft({ ...draft, createdFrom: event.target.value })}
            />
          </div>
          <div>
            <label htmlFor="company-to">Created to</label>
            <input
              id="company-to"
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
          <button
            className="button button-small staff-button-secondary"
            type="button"
            onClick={() => {
              setFilterError(null)
              setDraft(EMPTY_FILTERS)
              setFilters(EMPTY_FILTERS)
            }}
          >
            Clear
          </button>
        </div>
      </form>
      {companies.status === 'loading' ? <LoadingState label="Loading companies" /> : null}
      {companies.status === 'error' ? (
        <ErrorState message={companies.error ?? 'Companies could not be loaded.'} onRetry={companies.reload} />
      ) : null}
      {companies.status === 'empty' ? (
        <EmptyState title="No matching companies" message="No accessible company matches these filters." />
      ) : null}
      {companies.status === 'ready' && companies.data ? (
        <>
          <ul className="staff-list">
            {companies.data.data.map((company) => (
              <li key={company.id}>
                <Link to={`/staff/companies/${company.id}`}>
                  <strong>{company.name}</strong>
                  <span>
                    {company.industry ?? 'No industry'} · {organizationLabel(company.organizationId, organizations)} ·{' '}
                    {formatDate(company.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager meta={companies.data.meta} onPage={companies.setPage} label="Companies" />
        </>
      ) : null}
      {canCreateCompanies(session) ? (
        <form className="staff-form" onSubmit={(event) => void onCreate(event)}>
          <h2>New company</h2>
          <label htmlFor="company-name">Name</label>
          <input id="company-name" required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
          <OrganizationField organizations={organizations} value={organizationId} onChange={setOrganizationId} />
          <FormFeedback error={form.error} success={form.success} />
          <button className="button button-small" type="submit" disabled={form.busy}>
            {form.busy ? 'Saving…' : 'Create company'}
          </button>
        </form>
      ) : null}
    </section>
  )
}
