import { recordStaffAudit, type StaffActor, type StaffAuditAction } from '../audit/staffAudit.ts'
import type { Pool } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { conflictError, notFoundError, validationError } from '../validation/errors.ts'
import { lockInvoiceForBalance } from './invoiceRepository.ts'
import { recomputeInvoiceBalance } from './invoiceService.ts'
import { compareMoney, normalizeAmount } from './money.ts'
import { nextDocumentNumber } from './numbering.ts'
import {
  getPaymentInScope,
  insertPayment,
  listPaymentsPage,
  setPaymentStatus,
  type PaymentListFilters,
} from './paymentRepository.ts'
import type { CommercialScope } from './scope.ts'
import { assertPaymentTransition, PAYABLE_INVOICE_STATUSES } from './transitions.ts'
import type { Invoice, PaymentStatus } from './types.ts'
import type { CreatePaymentInput } from './validation.ts'

const CLOCK_SKEW_MS = 5 * 60 * 1000

const STATUS_AUDIT: Record<Exclude<PaymentStatus, 'PENDING'>, StaffAuditAction> = {
  SUCCEEDED: 'PAYMENT_SUCCEEDED',
  FAILED: 'PAYMENT_FAILED',
  CANCELLED: 'PAYMENT_CANCELLED',
  REFUNDED: 'PAYMENT_REFUNDED',
}

function resolvePaidAt(status: PaymentStatus, paidAt: string | undefined): string | null {
  if (paidAt && status !== 'SUCCEEDED') throw validationError('A payment time applies only to succeeded payments.')
  if (status !== 'SUCCEEDED') return null
  if (paidAt && Date.parse(paidAt) > Date.now() + CLOCK_SKEW_MS) throw validationError('The payment time cannot be in the future.')
  return paidAt ?? new Date().toISOString()
}

function assertPayable(invoice: Invoice, amount: string) {
  if (!PAYABLE_INVOICE_STATUSES.includes(invoice.status)) {
    throw conflictError('Payments can only be recorded against issued, partially paid or overdue invoices.')
  }
  if (compareMoney(amount, invoice.amountDue) > 0) {
    throw conflictError(`The payment exceeds the outstanding balance of ${invoice.amountDue} ${invoice.currency}.`)
  }
}

export async function listPayments(pool: Pool, scope: CommercialScope, filters: PaymentListFilters, page: PageInput) {
  const result = await listPaymentsPage(pool, scope, filters, page)
  return { data: result.rows, meta: { page: page.page, limit: page.limit, total: result.total } }
}

export async function getPayment(pool: Pool, scope: CommercialScope, id: string) {
  const payment = await getPaymentInScope(pool, id, scope)
  if (!payment) throw notFoundError('Payment not found.')
  return payment
}

/** Records a payment. Nothing is charged, captured, or sent to a processor. */
export async function createPayment(pool: Pool, scope: CommercialScope, input: CreatePaymentInput, actor: StaffActor) {
  const amount = normalizeAmount(input.amount)
  const paidAt = resolvePaidAt(input.status, input.paidAt)
  const id = await withTransaction(pool, async (client) => {
    const invoice = await lockInvoiceForBalance(client, input.invoiceId, scope)
    if (!invoice) throw validationError('invoiceId is not an accessible invoice.')
    if (input.currency && input.currency !== invoice.currency) {
      throw validationError(`The payment currency must match the invoice currency (${invoice.currency}).`)
    }
    assertPayable(invoice, amount)
    const paymentNumber = await nextDocumentNumber(client, 'PAYMENT')
    const paymentId = await insertPayment(client, {
      organizationId: invoice.organizationId,
      accountId: invoice.accountId,
      invoiceId: invoice.id,
      paymentNumber,
      amount,
      currency: invoice.currency,
      status: input.status,
      method: input.method,
      provider: input.provider,
      providerReference: input.providerReference,
      paidAt,
      createdBy: actor.staffUserId,
    })
    await recordStaffAudit(client, actor, {
      action: 'PAYMENT_CREATED',
      resourceType: 'payment',
      resourceId: paymentId,
      organizationId: invoice.organizationId,
      metadata: { paymentNumber, invoiceNumber: invoice.invoiceNumber, amount, currency: invoice.currency, status: input.status },
    })
    if (input.status === 'SUCCEEDED') {
      await recordStaffAudit(client, actor, {
        action: 'PAYMENT_SUCCEEDED',
        resourceType: 'payment',
        resourceId: paymentId,
        organizationId: invoice.organizationId,
        metadata: { paymentNumber, amount, currency: invoice.currency },
      })
      await recomputeInvoiceBalance(client, invoice, actor)
    }
    return paymentId
  })
  return getPayment(pool, scope, id)
}

export async function changePaymentStatus(
  pool: Pool,
  scope: CommercialScope,
  id: string,
  input: { status: Exclude<PaymentStatus, 'PENDING'>; paidAt?: string },
  actor: StaffActor,
) {
  const paidAt = resolvePaidAt(input.status, input.paidAt)
  await withTransaction(pool, async (client) => {
    const current = await getPaymentInScope(client, id, scope)
    if (!current) throw notFoundError('Payment not found.')
    // Lock order is invoice, then payment: the same order payment creation uses.
    const invoice = await lockInvoiceForBalance(client, current.invoiceId, scope)
    if (!invoice) throw notFoundError('Payment not found.')
    const payment = await getPaymentInScope(client, id, scope, 'FOR UPDATE OF pm')
    if (!payment) throw notFoundError('Payment not found.')
    assertPaymentTransition(payment.status, input.status)
    if (input.status === 'SUCCEEDED') assertPayable(invoice, payment.amount)
    await setPaymentStatus(client, id, input.status, paidAt)
    await recordStaffAudit(client, actor, {
      action: STATUS_AUDIT[input.status],
      resourceType: 'payment',
      resourceId: id,
      organizationId: payment.organizationId,
      metadata: {
        paymentNumber: payment.paymentNumber,
        amount: payment.amount,
        currency: payment.currency,
        fromStatus: payment.status,
        toStatus: input.status,
      },
    })
    if (input.status === 'SUCCEEDED' || input.status === 'REFUNDED') {
      await recomputeInvoiceBalance(client, invoice, actor)
    }
  })
  return getPayment(pool, scope, id)
}
