import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatMoney, paymentMethodLabel } from '../../../lib/commercialFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { FormFeedback } from '../../components/FormFeedback.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { useStaffQuery } from '../../hooks/useStaffQuery.ts'
import { useSubmit } from '../../hooks/useSubmit.ts'
import { formatDate } from '../../lib/labels.ts'
import { hasPermission } from '../../lib/permissions.ts'
import { fetchPayment, setPaymentStatus } from '../../commercial/api.ts'
import { StatusActions } from '../../commercial/components/StatusActions.tsx'
import { localDateTimeToIso, PAYMENT_NEXT } from '../../commercial/transitions.ts'
import type { Payment, PaymentStatus } from '../../commercial/types.ts'

const PAYMENT_ACTION_LABELS: Partial<Record<PaymentStatus, string>> = {
  FAILED: 'Record as failed',
  CANCELLED: 'Cancel record',
  REFUNDED: 'Record refund',
}

export function PaymentDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const payment = useStaffQuery(`commercial-payment:${id}`, () => fetchPayment(id), () => false)
  const status = useSubmit()
  const record = payment.data
  const canRecord = hasPermission(session, 'commercial.payments.create')
  const next = record && canRecord ? PAYMENT_NEXT[record.status].filter((value) => value !== 'SUCCEEDED') : []

  const changeStatus = async (value: Exclude<PaymentStatus, 'PENDING'>) => {
    if (!record) return
    const saved = await status.submit(
      () => setPaymentStatus(record.id, { status: value }),
      `Payment record is now ${commercialStatusLabel(value).toLowerCase()}.`,
    )
    if (saved) payment.reload()
  }

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/commercial/payments/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/commercial/payments">Payment records</Link>
      </p>
      {payment.status === 'loading' ? <LoadingState label="Loading payment record" /> : null}
      {payment.status === 'error' ? (
        <ErrorState message={payment.error ?? 'This payment record is not available.'} onRetry={payment.reload} />
      ) : null}
      {record ? (
        <>
          <h1>
            {record.paymentNumber} · {formatMoney(record.amount, record.currency)}
          </h1>
          <p>
            <StatusBadge label={commercialStatusLabel(record.status)} /> {paymentMethodLabel(record.method)}
          </p>
          <dl className="staff-facts">
            <div>
              <dt>Invoice</dt>
              <dd>
                <Link to={`/staff/commercial/invoices/${record.invoiceId}`}>{record.invoiceNumber}</Link>
              </dd>
            </div>
            <div>
              <dt>Account</dt>
              <dd>
                <Link to={`/staff/commercial/accounts/${record.accountId}`}>{record.accountName}</Link>
              </dd>
            </div>
            <div>
              <dt>Received</dt>
              <dd>{record.paidAt ? formatDate(record.paidAt) : 'Not received'}</dd>
            </div>
            <div>
              <dt>Refunded</dt>
              <dd>{record.refundedAt ? formatDate(record.refundedAt) : 'No'}</dd>
            </div>
            <div>
              <dt>Provider or bank</dt>
              <dd>{record.provider ?? 'Not recorded'}</dd>
            </div>
            <div>
              <dt>Reference</dt>
              <dd>{record.providerReference ?? 'Not recorded'}</dd>
            </div>
            <div>
              <dt>Recorded</dt>
              <dd>{formatDate(record.createdAt)}</dd>
            </div>
          </dl>
          <p className="staff-meta">
            Status changes only update this record and the invoice balance. A refund must be made outside this system first.
          </p>
          {canRecord && record.status === 'PENDING' ? <ReceivedForm payment={record} form={status} onSaved={payment.reload} /> : null}
          <StatusActions
            heading="Other outcomes"
            noun="payment record"
            statuses={next}
            busy={status.busy}
            actionLabel={(value) => PAYMENT_ACTION_LABELS[value] ?? commercialStatusLabel(value)}
            onChange={(value) => void changeStatus(value)}
          />
          <FormFeedback error={status.error} success={status.success} />
        </>
      ) : null}
    </section>
  )
}

function ReceivedForm({ payment, form, onSaved }: { payment: Payment; form: ReturnType<typeof useSubmit>; onSaved: () => void }) {
  const [paidAt, setPaidAt] = useState('')

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const iso = localDateTimeToIso(paidAt)
    if (paidAt && !iso) {
      form.fail('Enter a valid received date and time.')
      return
    }
    const saved = await form.submit(
      () => setPaymentStatus(payment.id, { status: 'SUCCEEDED', ...(iso ? { paidAt: iso } : {}) }),
      'Payment recorded as received.',
    )
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>Record funds received</h2>
      <p className="staff-meta">The server refuses this if the amount now exceeds the invoice balance.</p>
      <label htmlFor="payment-received-at">Received at (optional; defaults to now)</label>
      <input id="payment-received-at" type="datetime-local" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Mark as received'}
      </button>
    </form>
  )
}
