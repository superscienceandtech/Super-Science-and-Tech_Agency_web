import { Link } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatMoney, paymentMethodLabel } from '../../../lib/commercialFormat.ts'
import { useClientAuth } from '../../auth/ClientAuthContext.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { formatDate } from '../../lib/format.ts'
import { canReadInvoices, canReadPayments } from '../../lib/permissions.ts'
import { listClientPayments } from '../../commercial/api.ts'
import { ClientPager, CommercialGate } from '../../commercial/components.tsx'
import { commercialTone } from '../../commercial/tone.ts'
import { useClientPage } from '../../commercial/useClientPage.ts'

export function ClientPaymentsPage() {
  return (
    <section className="portal-page">
      <PageMeta path="/portal/payments" />
      <p className="portal-kicker">Billing</p>
      <h1>Payment records</h1>
      <p className="portal-lede">
        Payments your agency has recorded against your invoices. These are records only: this portal does not take or store card or
        bank details.
      </p>
      <CommercialGate permission="portal.payments.read" what="payment records">
        <PaymentList />
      </CommercialGate>
    </section>
  )
}

function PaymentList() {
  const { session } = useClientAuth()
  const list = useClientPage('client-payments', canReadPayments(session), listClientPayments)
  if (list.status === 'loading') return <LoadingState label="Loading payment records" />
  if (list.status === 'error') return <ErrorState message={list.error ?? 'Payment records could not be loaded.'} onRetry={list.reload} />
  if (list.status === 'empty' || !list.data) {
    return <EmptyState title="No payment records yet" body="No payment has been recorded for this organization's invoices." />
  }
  const invoiceLinks = canReadInvoices(session)
  return (
    <>
      <ul className="portal-card-list">
        {list.data.data.map((payment) => (
          <li key={payment.number} className="portal-card">
            <div className="portal-card-head">
              <h2>
                {payment.number} · {formatMoney(payment.amount, payment.currency)}
              </h2>
              <StatusBadge label={commercialStatusLabel(payment.status)} tone={commercialTone(payment.status)} />
            </div>
            <p className="portal-meta">
              {paymentMethodLabel(payment.method)} · Invoice{' '}
              {invoiceLinks ? <Link to={`/portal/invoices/${payment.invoiceNumber}`}>{payment.invoiceNumber}</Link> : payment.invoiceNumber}
              {payment.paidAt ? ` · Received ${formatDate(payment.paidAt)}` : ` · Recorded ${formatDate(payment.createdAt)}`}
              {payment.refundedAt ? ` · Refunded ${formatDate(payment.refundedAt)}` : ''}
            </p>
          </li>
        ))}
      </ul>
      <ClientPager meta={list.data.meta} onPage={list.setPage} label="Payment records" />
    </>
  )
}
