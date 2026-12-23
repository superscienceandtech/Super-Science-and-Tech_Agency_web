import { recordStaffAudit, type StaffActor } from '../audit/staffAudit.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { conflictError, notFoundError, validationError } from '../validation/errors.ts'
import { getAccountInScope } from './accountRepository.ts'
import { findContractForAccount } from './contractRepository.ts'
import {
  countPendingPayments,
  currentDate,
  getInvoiceInScope,
  insertInvoice,
  listInvoicesPage,
  sumSucceededPayments,
  updateInvoice as updateInvoiceRow,
  type InvoiceListFilters,
} from './invoiceRepository.ts'
import { countItems, listItems, replaceItems } from './itemRepository.ts'
import { fromMinor, isZero, priceLines, toMinor, type LineInput } from './money.ts'
import { nextDocumentNumber } from './numbering.ts'
import { findProposalForAccount } from './proposalRepository.ts'
import type { CommercialScope } from './scope.ts'
import { assertInvoiceTransition, balanceStatus, type InvoiceRequestableStatus } from './transitions.ts'
import type { ContractStatus, Invoice, InvoiceDetail } from './types.ts'
import type { CreateInvoiceInput, PatchInvoiceInput } from './validation.ts'

const INVOICEABLE_CONTRACT_STATUSES: readonly ContractStatus[] = ['ACTIVE', 'EXPIRED', 'TERMINATED']

export async function listInvoices(pool: Pool, scope: CommercialScope, filters: InvoiceListFilters, page: PageInput) {
  const result = await listInvoicesPage(pool, scope, filters, page)
  return { data: result.rows, meta: { page: page.page, limit: page.limit, total: result.total } }
}

export async function getInvoice(pool: Pool, scope: CommercialScope, id: string): Promise<InvoiceDetail> {
  const invoice = await getInvoiceInScope(pool, id, scope)
  if (!invoice) throw notFoundError('Invoice not found.')
  return { ...invoice, items: await listItems(pool, 'invoice', id) }
}

export async function createInvoice(pool: Pool, scope: CommercialScope, input: CreateInvoiceInput, actor: StaffActor) {
  const id = await withTransaction(pool, async (client) => {
    const account = await getAccountInScope(client, input.accountId, scope, 'FOR SHARE OF a')
    if (!account) throw validationError('accountId is not an accessible commercial account.')
    if (account.status !== 'ACTIVE') throw conflictError('Inactive accounts cannot receive new invoices.')
    if (input.contractId) {
      const contract = await findContractForAccount(client, input.contractId, account.id)
      if (!contract) throw validationError('contractId must reference a contract for the same account.')
      if (!INVOICEABLE_CONTRACT_STATUSES.includes(contract.status)) {
        throw conflictError('Only an active, expired or terminated contract can be invoiced.')
      }
    }
    let lines: LineInput[] = input.items ?? []
    if (input.proposalId) {
      const proposal = await findProposalForAccount(client, input.proposalId, account.id)
      if (!proposal) throw validationError('proposalId must reference a proposal for the same account.')
      if (proposal.status !== 'ACCEPTED') throw conflictError('Only an accepted proposal can be invoiced.')
      if (!input.items) lines = await listItems(client, 'proposal', proposal.id)
    }
    const priced = priceLines(lines)
    const invoiceNumber = await nextDocumentNumber(client, 'INVOICE')
    const invoiceId = await insertInvoice(client, {
      organizationId: account.organizationId,
      accountId: account.id,
      contractId: input.contractId,
      proposalId: input.proposalId,
      invoiceNumber,
      currency: account.currency,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      notes: input.notes,
      totals: priced.totals,
      createdBy: actor.staffUserId,
    })
    await replaceItems(client, 'invoice', invoiceId, priced.items)
    await recordStaffAudit(client, actor, {
      action: 'INVOICE_CREATED',
      resourceType: 'invoice',
      resourceId: invoiceId,
      organizationId: account.organizationId,
      metadata: { invoiceNumber, currency: account.currency, total: priced.totals.total },
    })
    return invoiceId
  })
  return getInvoice(pool, scope, id)
}

export async function updateInvoice(
  pool: Pool,
  scope: CommercialScope,
  id: string,
  input: PatchInvoiceInput,
  actor: StaffActor,
) {
  await withTransaction(pool, async (client) => {
    const invoice = await getInvoiceInScope(client, id, scope, 'FOR UPDATE OF i')
    if (!invoice) throw notFoundError('Invoice not found.')
    const changesTerms = Object.keys(input).some((key) => key !== 'notes')
    if (changesTerms && invoice.status !== 'DRAFT') {
      throw conflictError('Only draft invoices can change terms. Internal notes can be updated at any time.')
    }
    const issueDate = input.issueDate === undefined ? invoice.issueDate : input.issueDate
    const dueDate = input.dueDate === undefined ? invoice.dueDate : input.dueDate
    if (issueDate && dueDate && dueDate < issueDate) throw validationError('The due date must not be before the issue date.')
    const fields: Record<string, unknown> = { issueDate: input.issueDate, dueDate: input.dueDate, notes: input.notes }
    if (input.items) {
      const priced = priceLines(input.items)
      await replaceItems(client, 'invoice', id, priced.items)
      Object.assign(fields, priced.totals, { amountPaid: '0.00', amountDue: priced.totals.total })
    }
    await updateInvoiceRow(client, id, fields)
    await recordStaffAudit(client, actor, {
      action: 'INVOICE_UPDATED',
      resourceType: 'invoice',
      resourceId: id,
      organizationId: invoice.organizationId,
      metadata: { invoiceNumber: invoice.invoiceNumber, fields: Object.keys(input).sort().join(',') },
    })
  })
  return getInvoice(pool, scope, id)
}

export async function issueInvoice(
  pool: Pool,
  scope: CommercialScope,
  id: string,
  input: { issueDate?: string },
  actor: StaffActor,
) {
  await withTransaction(pool, async (client) => {
    const invoice = await getInvoiceInScope(client, id, scope, 'FOR UPDATE OF i')
    if (!invoice) throw notFoundError('Invoice not found.')
    assertInvoiceTransition(invoice.status, 'ISSUED')
    if ((await countItems(client, 'invoice', id)) === 0) throw conflictError('Add at least one line item before issuing.')
    if (isZero(invoice.total)) throw conflictError('An invoice with a zero total cannot be issued.')
    if (!invoice.dueDate) throw conflictError('Set a due date before issuing the invoice.')
    const issueDate = input.issueDate ?? invoice.issueDate ?? (await currentDate(client))
    if (invoice.dueDate < issueDate) throw validationError('The due date must not be before the issue date.')
    const account = await getAccountInScope(client, invoice.accountId, scope, 'FOR SHARE OF a')
    if (account?.status !== 'ACTIVE') throw conflictError('Invoices for inactive accounts cannot be issued.')
    await updateInvoiceRow(
      client,
      id,
      { status: 'ISSUED', issueDate, amountPaid: '0.00', amountDue: invoice.total },
      { issue: true },
    )
    await recordStaffAudit(client, actor, {
      action: 'INVOICE_ISSUED',
      resourceType: 'invoice',
      resourceId: id,
      organizationId: invoice.organizationId,
      metadata: { invoiceNumber: invoice.invoiceNumber, currency: invoice.currency, total: invoice.total },
    })
  })
  return getInvoice(pool, scope, id)
}

export async function changeInvoiceStatus(
  pool: Pool,
  scope: CommercialScope,
  id: string,
  status: InvoiceRequestableStatus,
  actor: StaffActor,
) {
  await withTransaction(pool, async (client) => {
    const invoice = await getInvoiceInScope(client, id, scope, 'FOR UPDATE OF i')
    if (!invoice) throw notFoundError('Invoice not found.')
    assertInvoiceTransition(invoice.status, status)
    if (status === 'VOID' && invoice.status !== 'DRAFT') {
      if (!isZero(invoice.amountPaid) || (await countPendingPayments(client, id)) > 0) {
        throw conflictError('An invoice with succeeded or pending payments cannot be voided.')
      }
    }
    if (status === 'OVERDUE' && (!invoice.dueDate || invoice.dueDate >= (await currentDate(client)))) {
      throw conflictError('An invoice can only be marked overdue after its due date.')
    }
    await updateInvoiceRow(client, id, { status })
    await recordStaffAudit(client, actor, {
      action: status === 'VOID' ? 'INVOICE_VOIDED' : 'INVOICE_UPDATED',
      resourceType: 'invoice',
      resourceId: id,
      organizationId: invoice.organizationId,
      metadata: { invoiceNumber: invoice.invoiceNumber, fromStatus: invoice.status, toStatus: status },
    })
  })
  return getInvoice(pool, scope, id)
}

/**
 * Recomputes amount_paid / amount_due from SUCCEEDED payments and derives the balance status.
 * The caller must hold the invoice row lock in the same transaction.
 */
export async function recomputeInvoiceBalance(client: PoolClient, invoice: Invoice, actor: StaffActor) {
  const paidMinor = toMinor(await sumSucceededPayments(client, invoice.id))
  const totalMinor = toMinor(invoice.total)
  if (paidMinor > totalMinor) throw conflictError('Succeeded payments would exceed the invoice total.')
  const dueMinor = totalMinor - paidMinor
  const status = balanceStatus(invoice.status, { paidMinor, dueMinor }, invoice.status === 'OVERDUE')
  await updateInvoiceRow(client, invoice.id, {
    amountPaid: fromMinor(paidMinor),
    amountDue: fromMinor(dueMinor),
    status,
  })
  if (status !== invoice.status) {
    await recordStaffAudit(client, actor, {
      action: 'INVOICE_UPDATED',
      resourceType: 'invoice',
      resourceId: invoice.id,
      organizationId: invoice.organizationId,
      metadata: { invoiceNumber: invoice.invoiceNumber, fromStatus: invoice.status, toStatus: status, reason: 'payment' },
    })
  }
}
