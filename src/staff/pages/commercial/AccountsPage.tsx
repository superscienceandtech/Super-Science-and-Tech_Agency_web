import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel } from '../../../lib/commercialFormat.ts'
import { fetchCompanies } from '../../api/resources.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { FormFeedback } from '../../components/FormFeedback.tsx'
import { OrganizationField } from '../../components/OrganizationField.tsx'
import { useStaffQuery } from '../../hooks/useStaffQuery.ts'
import { useSubmit } from '../../hooks/useSubmit.ts'
import { organizationLabel } from '../../lib/labels.ts'
import { listKey, listQuery } from '../../lib/paging.ts'
import { organizationIdForCreate } from '../../lib/payloads.ts'
import { canReadCompanies, hasPermission } from '../../lib/permissions.ts'
import { createAccount, fetchAccounts } from '../../commercial/api.ts'
import { CommercialList } from '../../commercial/components/CommercialList.tsx'
import { ACCOUNT_STATUSES, type CommercialAccount } from '../../commercial/types.ts'

export function AccountsPage() {
  const { session } = useStaffAuth()
  const organizations = session?.organizations ?? []
  return (
    <section className="staff-page">
      <PageMeta path="/staff/commercial/accounts" />
      <p className="staff-kicker">Commercial</p>
      <h1>Commercial accounts</h1>
      <p className="staff-lede">Billing accounts belong to one organization and have one fixed billing currency.</p>
      <CommercialList<CommercialAccount>
        name="accounts"
        noun="accounts"
        searchHint="Matches the account name."
        statuses={ACCOUNT_STATUSES}
        load={fetchAccounts}
        href={(account) => `/staff/commercial/accounts/${account.id}`}
        renderRow={(account) => (
          <>
            <strong>{account.name}</strong>
            <span>
              {account.currency} · {commercialStatusLabel(account.status)} · {organizationLabel(account.organizationId, organizations)}
              {account.companyName ? ` · ${account.companyName}` : ''}
            </span>
          </>
        )}
      />
      {hasPermission(session, 'commercial.accounts.create') ? <CreateAccountForm /> : null}
    </section>
  )
}

function CreateAccountForm() {
  const { session } = useStaffAuth()
  const navigate = useNavigate()
  const organizations = session?.organizations ?? []
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState('')
  const [billingEmail, setBillingEmail] = useState('')
  const [billingAddress, setBillingAddress] = useState('')
  const [organizationId, setOrganizationId] = useState('')
  const [companyId, setCompanyId] = useState('')
  const form = useSubmit()
  const targetOrganization = organizations.length === 1 ? organizations[0].id : organizationId
  const companyQuery = listQuery({ organizationId: targetOrganization || undefined, limit: 100 })
  const companiesAllowed = canReadCompanies(session) && Boolean(targetOrganization)
  const companies = useStaffQuery(
    listKey('account-company-options', companyQuery),
    () => (companiesAllowed ? fetchCompanies(companyQuery) : Promise.resolve(null)),
    () => false,
  )

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const code = currency.trim().toUpperCase()
    if (!/^[A-Z]{3}$/.test(code)) {
      form.fail('Enter a 3-letter ISO 4217 currency code, for example USD.')
      return
    }
    const scoped = organizationIdForCreate(organizations, organizationId)
    let createdId = ''
    const saved = await form.submit(async () => {
      const created = await createAccount({
        name: name.trim(),
        currency: code,
        ...(scoped ? { organizationId: scoped } : {}),
        ...(companyId ? { companyId } : {}),
        ...(billingEmail.trim() ? { billingEmail: billingEmail.trim() } : {}),
        ...(billingAddress.trim() ? { billingAddress: billingAddress.trim() } : {}),
      })
      createdId = created.id
    }, 'Account created.')
    if (saved && createdId) navigate(`/staff/commercial/accounts/${createdId}`)
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>New commercial account</h2>
      {organizations.length === 0 ? (
        <p>An active organization membership is required to create commercial accounts.</p>
      ) : null}
      <label htmlFor="account-name">Account name</label>
      <input id="account-name" required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
      <label htmlFor="account-currency">Billing currency</label>
      <input
        id="account-currency"
        required
        maxLength={3}
        autoCapitalize="characters"
        aria-describedby="account-currency-hint"
        value={currency}
        onChange={(event) => setCurrency(event.target.value)}
      />
      <p id="account-currency-hint" className="staff-meta">
        3-letter ISO 4217 code such as USD, EUR or BDT. It is locked once priced documents exist. There is no currency conversion.
      </p>
      <label htmlFor="account-email">Billing email (optional)</label>
      <input
        id="account-email"
        type="email"
        maxLength={320}
        value={billingEmail}
        onChange={(event) => setBillingEmail(event.target.value)}
      />
      <label htmlFor="account-address">Billing address (optional)</label>
      <textarea id="account-address" maxLength={1000} value={billingAddress} onChange={(event) => setBillingAddress(event.target.value)} />
      <OrganizationField
        organizations={organizations}
        value={organizationId}
        onChange={(value) => {
          setOrganizationId(value)
          setCompanyId('')
        }}
      />
      {companiesAllowed && companies.data ? (
        <>
          <label htmlFor="account-company">Linked CRM company (optional)</label>
          <select id="account-company" value={companyId} onChange={(event) => setCompanyId(event.target.value)}>
            <option value="">No linked company</option>
            {companies.data.data.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>
        </>
      ) : null}
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy || organizations.length === 0}>
        {form.busy ? 'Saving…' : 'Create account'}
      </button>
    </form>
  )
}
