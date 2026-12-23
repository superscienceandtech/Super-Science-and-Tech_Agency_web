import { recordStaffAudit, type StaffActor, type StaffAuditAction } from '../audit/staffAudit.ts'
import type { StaffGrants } from '../auth/authorizationRepository.ts'
import type { Pool } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { conflictError, forbiddenError, notFoundError, validationError } from '../validation/errors.ts'
import { getAccountInScope } from './accountRepository.ts'
import { countItems, listItems, replaceItems } from './itemRepository.ts'
import { currentDate } from './invoiceRepository.ts'
import { priceLines } from './money.ts'
import { nextDocumentNumber } from './numbering.ts'
import {
  getProposalInScope,
  insertProposal,
  listProposalsPage,
  updateProposal as updateProposalRow,
  type ProposalListFilters,
} from './proposalRepository.ts'
import type { CommercialScope } from './scope.ts'
import { assertProposalTransition } from './transitions.ts'
import type { ProposalDetail, ProposalStatus } from './types.ts'
import type { CreateProposalInput, PatchProposalInput } from './validation.ts'

export async function listProposals(pool: Pool, scope: CommercialScope, filters: ProposalListFilters, page: PageInput) {
  const result = await listProposalsPage(pool, scope, filters, page)
  return { data: result.rows, meta: { page: page.page, limit: page.limit, total: result.total } }
}

export async function getProposal(pool: Pool, scope: CommercialScope, id: string): Promise<ProposalDetail> {
  const proposal = await getProposalInScope(pool, id, scope)
  if (!proposal) throw notFoundError('Proposal not found.')
  return { ...proposal, items: await listItems(pool, 'proposal', id) }
}

export async function createProposal(pool: Pool, scope: CommercialScope, input: CreateProposalInput, actor: StaffActor) {
  const priced = priceLines(input.items)
  const id = await withTransaction(pool, async (client) => {
    const account = await getAccountInScope(client, input.accountId, scope, 'FOR SHARE OF a')
    if (!account) throw validationError('accountId is not an accessible commercial account.')
    if (account.status !== 'ACTIVE') throw conflictError('Inactive accounts cannot receive new proposals.')
    const proposalNumber = await nextDocumentNumber(client, 'PROPOSAL')
    const proposalId = await insertProposal(client, {
      organizationId: account.organizationId,
      accountId: account.id,
      proposalNumber,
      title: input.title,
      currency: account.currency,
      validUntil: input.validUntil,
      notes: input.notes,
      totals: priced.totals,
      createdBy: actor.staffUserId,
    })
    await replaceItems(client, 'proposal', proposalId, priced.items)
    await recordStaffAudit(client, actor, {
      action: 'PROPOSAL_CREATED',
      resourceType: 'proposal',
      resourceId: proposalId,
      organizationId: account.organizationId,
      metadata: { proposalNumber, currency: account.currency, total: priced.totals.total },
    })
    return proposalId
  })
  return getProposal(pool, scope, id)
}

export async function updateProposal(
  pool: Pool,
  scope: CommercialScope,
  id: string,
  input: PatchProposalInput,
  actor: StaffActor,
) {
  await withTransaction(pool, async (client) => {
    const proposal = await getProposalInScope(client, id, scope, 'FOR UPDATE OF p')
    if (!proposal) throw notFoundError('Proposal not found.')
    const changesTerms = input.title !== undefined || input.validUntil !== undefined || input.items !== undefined
    if (changesTerms && proposal.status !== 'DRAFT') {
      throw conflictError('Only draft proposals can change terms. Internal notes can be updated at any time.')
    }
    const fields: Record<string, unknown> = { title: input.title, validUntil: input.validUntil, notes: input.notes }
    if (input.items) {
      const priced = priceLines(input.items)
      await replaceItems(client, 'proposal', id, priced.items)
      Object.assign(fields, priced.totals)
    }
    await updateProposalRow(client, id, fields)
    await recordStaffAudit(client, actor, {
      action: 'PROPOSAL_UPDATED',
      resourceType: 'proposal',
      resourceId: id,
      organizationId: proposal.organizationId,
      metadata: { proposalNumber: proposal.proposalNumber, fields: Object.keys(input).sort().join(',') },
    })
  })
  return getProposal(pool, scope, id)
}

const STATUS_AUDIT: Partial<Record<ProposalStatus, StaffAuditAction>> = {
  SENT: 'PROPOSAL_SENT',
  ACCEPTED: 'PROPOSAL_ACCEPTED',
  REJECTED: 'PROPOSAL_REJECTED',
}

export async function changeProposalStatus(
  pool: Pool,
  scope: CommercialScope,
  id: string,
  status: ProposalStatus,
  grants: StaffGrants,
  actor: StaffActor,
) {
  const required = status === 'SENT' ? 'commercial.proposals.send' : 'commercial.proposals.update'
  if (!grants.permissions.includes(required)) throw forbiddenError()
  await withTransaction(pool, async (client) => {
    const proposal = await getProposalInScope(client, id, scope, 'FOR UPDATE OF p')
    if (!proposal) throw notFoundError('Proposal not found.')
    assertProposalTransition(proposal.status, status)
    if (status === 'SENT') {
      if ((await countItems(client, 'proposal', id)) === 0) {
        throw conflictError('Add at least one line item before sending a proposal.')
      }
      if (proposal.validUntil && proposal.validUntil < (await currentDate(client))) {
        throw conflictError('The valid-until date has passed. Update it before sending.')
      }
      const account = await getAccountInScope(client, proposal.accountId, scope, 'FOR SHARE OF a')
      if (account?.status !== 'ACTIVE') throw conflictError('Proposals for inactive accounts cannot be sent.')
    }
    await updateProposalRow(client, id, { status })
    await recordStaffAudit(client, actor, {
      action: STATUS_AUDIT[status] ?? 'PROPOSAL_UPDATED',
      resourceType: 'proposal',
      resourceId: id,
      organizationId: proposal.organizationId,
      metadata: { proposalNumber: proposal.proposalNumber, fromStatus: proposal.status, toStatus: status },
    })
  })
  return getProposal(pool, scope, id)
}
