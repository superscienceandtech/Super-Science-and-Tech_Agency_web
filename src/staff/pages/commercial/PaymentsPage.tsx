import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatMoney, paymentMethodLabel } from '../../../lib/commercialFormat.ts'
import { formatDate } from '../../lib/labels.ts'
import { fetchPayments } from '../../commercial/api.ts'
import { CommercialList } from '../../commercial/components/CommercialList.tsx'
import { PAYMENT_STATUSES, type Payment } from '../../commercial/types.ts'

export function PaymentsPage() {
  return (
    <section className="staff-page">
      <PageMeta path="/staff/commercial/payments" />
      <p className="staff-kicker">Commercial</p>
      <h1>Payment records</h1>
      <p className="staff-lede">
        These are bookkeeping records of money handled outside this system. No payment is processed, charged or refunded here. Record
        a new payment from the invoice it settles.
      </p>
      <CommercialList<Payment>
        name="payments"
        noun="payment records"
        searchHint="Matches payment number, invoice number or account name."
        statuses={PAYMENT_STATUSES}
        load={fetchPayments}
        href={(row) => `/staff/commercial/payments/${row.id}`}
        renderRow={(row) => (
          <>
            <strong>
              {row.paymentNumber} · {formatMoney(row.amount, row.currency)}
            </strong>
            <span>
              {commercialStatusLabel(row.status)} · {paymentMethodLabel(row.method)} · {row.invoiceNumber} · {row.accountName}
              {row.paidAt ? ` · Received ${formatDate(row.paidAt)}` : ''}
            </span>
          </>
        )}
      />
    </section>
  )
}
