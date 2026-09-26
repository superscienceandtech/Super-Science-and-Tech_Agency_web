import { Link, useParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatDay, formatMoney } from '../../../lib/commercialFormat.ts'
import { useClientAuth } from '../../auth/ClientAuthContext.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { usePortalQuery } from '../../hooks/usePortalQuery.ts'
import { canReadContracts, canReadInvoices, canReadProposals } from '../../lib/permissions.ts'
import { getClientInvoice, isDocumentNumber, listClientInvoices } from '../../commercial/api.ts'
import { ClientLineItems, ClientPager, ClientTotals, CommercialGate } from '../../commercial/components.tsx'
import { commercialTone } from '../../commercial/tone.ts'
import { useClientPage } from '../../commercial/useClientPage.ts'

export function ClientInvoicesPage() {
  return (
    <section className="portal-page">
      <PageMeta path="/portal/invoices" />
      <p className="portal-kicker">Billing</p>
      <h1>Invoices</h1>
      <p className="portal-lede">
        Issued invoices for this organization. Balances reflect payments your agency has recorded. Payments cannot be made from this
        portal; follow the instructions from your agency.
      </p>
      <CommercialGate permission="portal.invoices.read" what="invoices">
        <InvoiceList />
      </CommercialGate>
    </section>
  )
}

function InvoiceList() {
  const { session } = useClientAuth()
  const list = useClientPage('client-invoices', canReadInvoices(session), listClientInvoices)
  if (list.status === 'loading') return <LoadingState label="Loading invoices" />
  if (list.status === 'error') return <ErrorState message={list.error ?? 'Invoices could not be loaded.'} onRetry={list.reload} />
  if (list.status === 'empty' || !list.data) {
    return <EmptyState title="No invoices yet" body="No invoice has been issued to this organization." />
  }
  return (
    <>
      <ul className="portal-card-list">
        {list.data.data.map((invoice) => (
          <li key={invoice.number} className="portal-card">
            <div className="portal-card-head">
              <h2>
                <Link to={`/portal/invoices/${invoice.number}`}>{invoice.number}</Link>
              </h2>
              <StatusBadge label={commercialStatusLabel(invoice.status)} tone={commercialTone(invoice.status)} />
            </div>
            <p>
              Balance due <strong>{formatMoney(invoice.amountDue, invoice.currency)}</strong> of{' '}
              {formatMoney(invoice.total, invoice.currency)}
            </p>
            <p className="portal-meta">
              Issued {formatDay(invoice.issueDate)} · Due {formatDay(invoice.dueDate)}
            </p>
          </li>
        ))}
      </ul>
      <ClientPager meta={list.data.meta} onPage={list.setPage} label="Invoices" />
    </>
  )
}

export function ClientInvoiceDetailPage() {
  const { number = '' } = useParams()
  return (
    <section className="portal-page">
      <PageMeta path={`/portal/invoices/${number}`} />
      <p className="portal-kicker">
        <Link to="/portal/invoices">Invoices</Link>
      </p>
      <CommercialGate permission="portal.invoices.read" what="invoices">
        <InvoiceDetail number={number} />
      </CommercialGate>
    </section>
  )
}

function InvoiceDetail({ number }: { number: string }) {
  const { session, scopeKey } = useClientAuth()
  const valid = isDocumentNumber(number, 'INV')
  const query = usePortalQuery(
    `client-invoice:${scopeKey}:${number}`,
    () => (valid ? getClientInvoice(number) : Promise.resolve(null)),
    (value) => value === null,
  )
  if (!valid || query.status === 'empty') {
    return <EmptyState title="Invoice not available" body="This invoice does not exist in the current organization." />
  }
  if (query.status === 'loading') return <LoadingState label="Loading invoice" />
  if (query.status === 'error' || !query.data) {
    return <ErrorState message={query.error ?? 'This invoice is not available.'} onRetry={query.reload} />
  }
  const invoice = query.data
  return (
    <>
      <div className="portal-card-head">
        <h1>{invoice.number}</h1>
        <StatusBadge label={commercialStatusLabel(invoice.status)} tone={commercialTone(invoice.status)} />
      </div>
      <dl className="portal-facts">
        <div>
          <dt>Account</dt>
          <dd>{invoice.accountName}</dd>
        </div>
        <div>
          <dt>Issue date</dt>
          <dd>{formatDay(invoice.issueDate)}</dd>
        </div>
        <div>
          <dt>Due date</dt>
          <dd>{formatDay(invoice.dueDate)}</dd>
        </div>
        <div>
          <dt>Contract</dt>
          <dd>
            {invoice.contractNumber && canReadContracts(session) ? (
              <Link to={`/portal/contracts/${invoice.contractNumber}`}>{invoice.contractNumber}</Link>
            ) : (
              (invoice.contractNumber ?? 'None')
            )}
          </dd>
        </div>
        <div>
          <dt>Proposal</dt>
          <dd>
            {invoice.proposalNumber && canReadProposals(session) ? (
              <Link to={`/portal/proposals/${invoice.proposalNumber}`}>{invoice.proposalNumber}</Link>
            ) : (
              (invoice.proposalNumber ?? 'None')
            )}
          </dd>
        </div>
      </dl>
      <ClientLineItems items={invoice.items} currency={invoice.currency} caption={`Line items for ${invoice.number}`} />
      <ClientTotals document={invoice} />
      <p className="portal-meta">
        The balance is updated when your agency records a payment. This portal does not accept or process payments.
      </p>
    </>
  )
}
