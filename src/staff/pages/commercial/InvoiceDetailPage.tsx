import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatDay, formatMoney, paymentMethodLabel } from '../../../lib/commercialFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { FormFeedback } from '../../components/FormFeedback.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { useStaffQuery } from '../../hooks/useStaffQuery.ts'
import { useSubmit } from '../../hooks/useSubmit.ts'
import { formatDate } from '../../lib/labels.ts'
import { hasPermission } from '../../lib/permissions.ts'
import { createPayment, fetchInvoice, fetchPayments, issueInvoice, setInvoiceStatus, updateInvoice } from '../../commercial/api.ts'
import { LineItemsEditor, LineItemsTable, TotalsFacts } from '../../commercial/components/LineItems.tsx'
import { RelatedList } from '../../commercial/components/RelatedList.tsx'
import { StatusActions } from '../../commercial/components/StatusActions.tsx'
import { draftsFromItems, isPositiveAmount, lineItemsPayload } from '../../commercial/lineItems.ts'
import { INVOICE_NEXT, localDateTimeToIso, localToday, PAYABLE_INVOICE_STATUSES } from '../../commercial/transitions.ts'
import { PAYMENT_METHODS, type InvoiceDetail, type PaymentMethod } from '../../commercial/types.ts'

const INVOICE_ACTION_LABELS = { OVERDUE: 'Mark as overdue', VOID: 'Void invoice', CANCELLED: 'Cancel draft' } as const

export function InvoiceDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const invoice = useStaffQuery(`commercial-invoice:${id}`, () => fetchInvoice(id), () => false)
  const [paymentsVersion, setPaymentsVersion] = useState(0)
  const status = useSubmit()
  const payment = useSubmit()
  const record = invoice.data
  const canUpdate = hasPermission(session, 'commercial.invoices.update')

  const changeStatus = async (value: 'OVERDUE' | 'VOID' | 'CANCELLED') => {
    if (!record) return
    payment.reset()
    const saved = await status.submit(() => setInvoiceStatus(record.id, value), `Invoice is now ${commercialStatusLabel(value).toLowerCase()}.`)
    if (saved) invoice.reload()
  }

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/commercial/invoices/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/commercial/invoices">Invoices</Link>
      </p>
      {invoice.status === 'loading' ? <LoadingState label="Loading invoice" /> : null}
      {invoice.status === 'error' ? (
        <ErrorState message={invoice.error ?? 'This invoice is not available.'} onRetry={invoice.reload} />
      ) : null}
      {record ? (
        <>
          <h1>{record.invoiceNumber}</h1>
          <p>
            <StatusBadge label={commercialStatusLabel(record.status)} />{' '}
            <Link to={`/staff/commercial/accounts/${record.accountId}`}>{record.accountName}</Link> · {record.currency}
          </p>
          <dl className="staff-facts">
            <div>
              <dt>Issue date</dt>
              <dd>{formatDay(record.issueDate)}</dd>
            </div>
            <div>
              <dt>Due date</dt>
              <dd>{formatDay(record.dueDate)}</dd>
            </div>
            <div>
              <dt>Contract</dt>
              <dd>
                {record.contractId && record.contractNumber ? (
                  <Link to={`/staff/commercial/contracts/${record.contractId}`}>{record.contractNumber}</Link>
                ) : (
                  'None'
                )}
              </dd>
            </div>
            <div>
              <dt>Proposal</dt>
              <dd>
                {record.proposalId && record.proposalNumber ? (
                  <Link to={`/staff/commercial/proposals/${record.proposalId}`}>{record.proposalNumber}</Link>
                ) : (
                  'None'
                )}
              </dd>
            </div>
            <div>
              <dt>Issued</dt>
              <dd>{record.issuedAt ? formatDate(record.issuedAt) : 'Not issued'}</dd>
            </div>
          </dl>
          <TotalsFacts document={record} />
          <LineItemsTable items={record.items} currency={record.currency} caption={`Line items for ${record.invoiceNumber}`} />
          <h2>Internal notes</h2>
          <p className="staff-text">{record.notes ?? 'No notes.'}</p>
          {record.status === 'DRAFT' && hasPermission(session, 'commercial.invoices.issue') ? (
            <IssueForm invoice={record} form={status} onSaved={invoice.reload} />
          ) : null}
          <StatusActions
            heading="Status"
            noun="invoice"
            statuses={canUpdate ? INVOICE_NEXT[record.status] : []}
            busy={status.busy}
            actionLabel={(value) => INVOICE_ACTION_LABELS[value]}
            onChange={(value) => void changeStatus(value)}
          />
          <FormFeedback error={status.error} success={status.success} />
          {canUpdate ? <InvoiceEditForm key={record.id} invoice={record} onSaved={invoice.reload} /> : null}
          {hasPermission(session, 'commercial.payments.read') ? (
            <RelatedList
              title="Payment records"
              name={`invoice-payments-${record.id}-${paymentsVersion}`}
              filters={{ invoiceId: record.id }}
              load={fetchPayments}
              href={(row) => `/staff/commercial/payments/${row.id}`}
              renderRow={(row) => (
                <>
                  <strong>
                    {row.paymentNumber} · {formatMoney(row.amount, row.currency)}
                  </strong>
                  <span>
                    {commercialStatusLabel(row.status)} · {paymentMethodLabel(row.method)}
                    {row.paidAt ? ` · ${formatDate(row.paidAt)}` : ''}
                  </span>
                </>
              )}
            />
          ) : null}
          {hasPermission(session, 'commercial.payments.create') && PAYABLE_INVOICE_STATUSES.includes(record.status) ? (
            <RecordPaymentForm
              key={record.id}
              invoice={record}
              form={payment}
              onSaved={() => {
                status.reset()
                invoice.reload()
                setPaymentsVersion((value) => value + 1)
              }}
            />
          ) : (
            <p className="staff-success" role="status">
              {payment.success ?? ''}
            </p>
          )}
        </>
      ) : null}
    </section>
  )
}

type Submitter = ReturnType<typeof useSubmit>

/** Uses the page-level submitter so the result stays announced after the form unmounts. */
function IssueForm({ invoice, form, onSaved }: { invoice: InvoiceDetail; form: Submitter; onSaved: () => void }) {
  const [issueDate, setIssueDate] = useState(invoice.issueDate ?? localToday())

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!invoice.dueDate) {
      form.fail('Set a due date before issuing.')
      return
    }
    if (issueDate && issueDate > invoice.dueDate) {
      form.fail('The issue date must be on or before the due date.')
      return
    }
    const saved = await form.submit(() => issueInvoice(invoice.id, issueDate ? { issueDate } : {}), 'Invoice issued.')
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>Issue invoice</h2>
      <p className="staff-meta">
        Issuing locks the line items and shares the invoice in the client portal. It does not send email or collect payment.
      </p>
      <label htmlFor="issue-date">Issue date</label>
      <input id="issue-date" type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Issuing…' : 'Issue invoice'}
      </button>
    </form>
  )
}

function InvoiceEditForm({ invoice, onSaved }: { invoice: InvoiceDetail; onSaved: () => void }) {
  const draft = invoice.status === 'DRAFT'
  const [issueDate, setIssueDate] = useState(invoice.issueDate ?? '')
  const [dueDate, setDueDate] = useState(invoice.dueDate ?? '')
  const [notes, setNotes] = useState(invoice.notes ?? '')
  const [lines, setLines] = useState(() => draftsFromItems(invoice.items))
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const body: Parameters<typeof updateInvoice>[1] = {}
    if (notes.trim() !== (invoice.notes ?? '')) body.notes = notes.trim() || null
    if (draft) {
      if (issueDate && dueDate && dueDate < issueDate) {
        form.fail('The due date must be on or after the issue date.')
        return
      }
      const items = lineItemsPayload(lines)
      if (!items.ok) {
        form.fail(items.error)
        return
      }
      if (issueDate !== (invoice.issueDate ?? '')) body.issueDate = issueDate || null
      if (dueDate !== (invoice.dueDate ?? '')) body.dueDate = dueDate || null
      body.items = items.items
    }
    if (Object.keys(body).length === 0) {
      form.fail('Nothing has changed.')
      return
    }
    const saved = await form.submit(() => updateInvoice(invoice.id, body), 'Invoice saved.')
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>{draft ? 'Edit draft' : 'Edit internal notes'}</h2>
      {!draft ? <p className="staff-meta">Dates and line items are locked once an invoice is issued.</p> : null}
      {draft ? (
        <>
          <label htmlFor="edit-invoice-issue">Issue date</label>
          <input id="edit-invoice-issue" type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
          <label htmlFor="edit-invoice-due">Due date</label>
          <input id="edit-invoice-due" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          <LineItemsEditor idPrefix="edit-invoice-line" lines={lines} onChange={setLines} />
        </>
      ) : null}
      <label htmlFor="edit-invoice-notes">Internal notes (never shown to clients)</label>
      <textarea id="edit-invoice-notes" maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Save invoice'}
      </button>
    </form>
  )
}

function RecordPaymentForm({ invoice, form, onSaved }: { invoice: InvoiceDetail; form: Submitter; onSaved: () => void }) {
  const [amount, setAmount] = useState(invoice.amountDue)
  const [method, setMethod] = useState<PaymentMethod>('BANK_TRANSFER')
  const [status, setStatus] = useState<'PENDING' | 'SUCCEEDED'>('PENDING')
  const [paidAt, setPaidAt] = useState('')
  const [provider, setProvider] = useState('')
  const [reference, setReference] = useState('')

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const value = amount.trim()
    if (!isPositiveAmount(value)) {
      form.fail('Enter an amount greater than zero with at most 2 decimals.')
      return
    }
    const paidIso = status === 'SUCCEEDED' ? localDateTimeToIso(paidAt) : undefined
    if (status === 'SUCCEEDED' && paidAt && !paidIso) {
      form.fail('Enter a valid received date and time.')
      return
    }
    const saved = await form.submit(
      () =>
        createPayment({
          invoiceId: invoice.id,
          amount: value,
          method,
          status,
          ...(paidIso ? { paidAt: paidIso } : {}),
          ...(provider.trim() ? { provider: provider.trim() } : {}),
          ...(reference.trim() ? { providerReference: reference.trim() } : {}),
        }),
      'Payment recorded.',
    )
    if (saved) {
      setAmount('')
      setPaidAt('')
      setProvider('')
      setReference('')
      onSaved()
    }
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>Record a payment</h2>
      <p className="staff-meta">
        This records money handled outside this system. Nothing is charged, captured or sent to a payment processor. Never enter card
        numbers, security codes or bank credentials.
      </p>
      <label htmlFor="payment-amount">Amount ({invoice.currency})</label>
      <input
        id="payment-amount"
        required
        inputMode="decimal"
        aria-describedby="payment-amount-hint"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
      />
      <p id="payment-amount-hint" className="staff-meta">
        Outstanding balance: {formatMoney(invoice.amountDue, invoice.currency)}. The server refuses amounts above the balance.
      </p>
      <label htmlFor="payment-method">Method</label>
      <select id="payment-method" value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
        {PAYMENT_METHODS.map((item) => (
          <option key={item} value={item}>
            {paymentMethodLabel(item)}
          </option>
        ))}
      </select>
      <label htmlFor="payment-status">Recorded status</label>
      <select id="payment-status" value={status} onChange={(event) => setStatus(event.target.value as 'PENDING' | 'SUCCEEDED')}>
        <option value="PENDING">Pending (not yet received)</option>
        <option value="SUCCEEDED">Succeeded (funds received)</option>
      </select>
      {status === 'SUCCEEDED' ? (
        <>
          <label htmlFor="payment-paid-at">Received at (optional; defaults to now)</label>
          <input id="payment-paid-at" type="datetime-local" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} />
        </>
      ) : null}
      <label htmlFor="payment-provider">Provider or bank (optional)</label>
      <input id="payment-provider" maxLength={80} value={provider} onChange={(event) => setProvider(event.target.value)} />
      <label htmlFor="payment-reference">Reference (optional)</label>
      <input
        id="payment-reference"
        maxLength={120}
        autoComplete="off"
        value={reference}
        onChange={(event) => setReference(event.target.value)}
      />
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Record payment'}
      </button>
    </form>
  )
}
