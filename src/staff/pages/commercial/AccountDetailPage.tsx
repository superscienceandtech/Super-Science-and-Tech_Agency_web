import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatMoney } from '../../../lib/commercialFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { FormFeedback } from '../../components/FormFeedback.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { useStaffQuery } from '../../hooks/useStaffQuery.ts'
import { useSubmit } from '../../hooks/useSubmit.ts'
import { formatDate, organizationLabel } from '../../lib/labels.ts'
import { hasPermission } from '../../lib/permissions.ts'
import { fetchAccount, fetchInvoices, fetchProposals, updateAccount } from '../../commercial/api.ts'
import { RelatedList } from '../../commercial/components/RelatedList.tsx'
import type { AccountStatus, CommercialAccount } from '../../commercial/types.ts'

export function AccountDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const account = useStaffQuery(`commercial-account:${id}`, () => fetchAccount(id), () => false)
  const record = account.data

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/commercial/accounts/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/commercial/accounts">Commercial accounts</Link>
      </p>
      {account.status === 'loading' ? <LoadingState label="Loading account" /> : null}
      {account.status === 'error' ? (
        <ErrorState message={account.error ?? 'This account is not available.'} onRetry={account.reload} />
      ) : null}
      {record ? (
        <>
          <h1>{record.name}</h1>
          <p>
            <StatusBadge label={commercialStatusLabel(record.status)} /> Billing currency {record.currency}
          </p>
          <dl className="staff-facts">
            <div>
              <dt>Organization</dt>
              <dd>{organizationLabel(record.organizationId, session?.organizations ?? [])}</dd>
            </div>
            <div>
              <dt>Linked company</dt>
              <dd>
                {record.companyId && record.companyName ? (
                  <Link to={`/staff/companies/${record.companyId}`}>{record.companyName}</Link>
                ) : (
                  'None'
                )}
              </dd>
            </div>
            <div>
              <dt>Billing email</dt>
              <dd>{record.billingEmail ?? 'Not set'}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDate(record.createdAt)}</dd>
            </div>
          </dl>
          <h2>Billing address</h2>
          <p className="staff-text">{record.billingAddress ?? 'Not set'}</p>
          {hasPermission(session, 'commercial.accounts.update') ? (
            <AccountEditForm key={record.id} account={record} onSaved={account.reload} />
          ) : null}
          {hasPermission(session, 'commercial.proposals.read') ? (
            <RelatedList
              title="Proposals"
              name={`account-proposals-${record.id}`}
              filters={{ accountId: record.id }}
              load={fetchProposals}
              href={(row) => `/staff/commercial/proposals/${row.id}`}
              renderRow={(row) => (
                <>
                  <strong>
                    {row.proposalNumber} · {row.title}
                  </strong>
                  <span>
                    {commercialStatusLabel(row.status)} · {formatMoney(row.total, row.currency)}
                  </span>
                </>
              )}
            />
          ) : null}
          {hasPermission(session, 'commercial.invoices.read') ? (
            <RelatedList
              title="Invoices"
              name={`account-invoices-${record.id}`}
              filters={{ accountId: record.id }}
              load={fetchInvoices}
              href={(row) => `/staff/commercial/invoices/${row.id}`}
              renderRow={(row) => (
                <>
                  <strong>{row.invoiceNumber}</strong>
                  <span>
                    {commercialStatusLabel(row.status)} · Total {formatMoney(row.total, row.currency)} · Due{' '}
                    {formatMoney(row.amountDue, row.currency)}
                  </span>
                </>
              )}
            />
          ) : null}
        </>
      ) : null}
    </section>
  )
}

function AccountEditForm({ account, onSaved }: { account: CommercialAccount; onSaved: () => void }) {
  const [name, setName] = useState(account.name)
  const [billingEmail, setBillingEmail] = useState(account.billingEmail ?? '')
  const [billingAddress, setBillingAddress] = useState(account.billingAddress ?? '')
  const [currency, setCurrency] = useState(account.currency)
  const [status, setStatus] = useState<AccountStatus>(account.status)
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const code = currency.trim().toUpperCase()
    if (!/^[A-Z]{3}$/.test(code)) {
      form.fail('Enter a 3-letter ISO 4217 currency code, for example USD.')
      return
    }
    const body = {
      ...(name.trim() !== account.name ? { name: name.trim() } : {}),
      ...(billingEmail.trim() !== (account.billingEmail ?? '') ? { billingEmail: billingEmail.trim() || null } : {}),
      ...(billingAddress.trim() !== (account.billingAddress ?? '') ? { billingAddress: billingAddress.trim() || null } : {}),
      ...(code !== account.currency ? { currency: code } : {}),
      ...(status !== account.status ? { status } : {}),
    }
    if (Object.keys(body).length === 0) {
      form.fail('Nothing has changed.')
      return
    }
    const saved = await form.submit(() => updateAccount(account.id, body), 'Account saved.')
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>Edit account</h2>
      <label htmlFor="edit-account-name">Account name</label>
      <input id="edit-account-name" required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
      <label htmlFor="edit-account-email">Billing email</label>
      <input
        id="edit-account-email"
        type="email"
        maxLength={320}
        value={billingEmail}
        onChange={(event) => setBillingEmail(event.target.value)}
      />
      <label htmlFor="edit-account-address">Billing address</label>
      <textarea
        id="edit-account-address"
        maxLength={1000}
        value={billingAddress}
        onChange={(event) => setBillingAddress(event.target.value)}
      />
      <label htmlFor="edit-account-currency">Billing currency</label>
      <input
        id="edit-account-currency"
        required
        maxLength={3}
        aria-describedby="edit-account-currency-hint"
        value={currency}
        onChange={(event) => setCurrency(event.target.value)}
      />
      <p id="edit-account-currency-hint" className="staff-meta">
        The server refuses a currency change once proposals, invoices or payments exist for this account.
      </p>
      <label htmlFor="edit-account-status">Status</label>
      <select id="edit-account-status" value={status} onChange={(event) => setStatus(event.target.value as AccountStatus)}>
        <option value="ACTIVE">Active</option>
        <option value="INACTIVE">Inactive (no new documents)</option>
      </select>
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Save account'}
      </button>
    </form>
  )
}
