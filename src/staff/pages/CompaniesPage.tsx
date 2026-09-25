import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { createCompany, fetchCompanies } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { OrganizationField } from '../components/OrganizationField.tsx'
import { Pager } from '../components/Pager.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { userSafeError } from '../lib/errors.ts'
import { organizationLabel } from '../lib/labels.ts'
import { filterByText, paginate } from '../lib/paging.ts'
import { organizationIdForCreate } from '../lib/payloads.ts'
import { canCreateCompanies } from '../lib/permissions.ts'

export function CompaniesPage() {
  const { session } = useStaffAuth()
  const companies = useStaffQuery('companies', fetchCompanies, (rows) => rows.length === 0)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [name, setName] = useState('')
  const [organizationId, setOrganizationId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const organizations = session?.organizations ?? []
  const view = paginate(filterByText(companies.data ?? [], query, (company) => `${company.name} ${company.industry ?? ''}`), page)

  const onCreate = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const scopedOrganizationId = organizationIdForCreate(organizations, organizationId)
      await createCompany({ name, ...(scopedOrganizationId ? { organizationId: scopedOrganizationId } : {}) })
      setName('')
      companies.reload()
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="staff-page">
      <PageMeta path="/staff/companies" />
      <p className="staff-kicker">Companies</p>
      <h1>Companies</h1>
      {companies.status === 'loading' ? <LoadingState label="Loading companies" /> : null}
      {companies.status === 'error' ? (
        <ErrorState message={companies.error ?? 'Companies could not be loaded.'} onRetry={companies.reload} />
      ) : null}
      {companies.status === 'empty' ? <EmptyState title="No companies" message="No accessible companies are recorded yet." /> : null}
      <label htmlFor="company-filter">Filter loaded records</label>
      <input id="company-filter" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} />
      <ul className="staff-list">
        {view.items.map((company) => (
          <li key={company.id}>
            <Link to={`/staff/companies/${company.id}`}>
              <strong>{company.name}</strong>
              <span>
                {company.industry ?? 'No industry'} · {organizationLabel(company.organizationId, organizations)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {view.total > 0 ? <Pager page={view.page} pages={view.pages} total={view.total} onPage={setPage} /> : null}
      {canCreateCompanies(session) ? (
        <form className="staff-form" onSubmit={(event) => void onCreate(event)}>
          <h2>New company</h2>
          <label htmlFor="company-name">Name</label>
          <input id="company-name" required value={name} onChange={(event) => setName(event.target.value)} />
          <OrganizationField organizations={organizations} value={organizationId} onChange={setOrganizationId} />
          {error ? <p role="alert">{error}</p> : null}
          <button className="button button-small" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Create company'}
          </button>
        </form>
      ) : null}
    </section>
  )
}
