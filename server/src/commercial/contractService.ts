import { recordStaffAudit, type StaffActor } from '../audit/staffAudit.ts'
import type { Pool } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { conflictError, notFoundError, validationError } from '../validation/errors.ts'
import { getAccountInScope } from './accountRepository.ts'
import {
  getContractInScope,
  insertContract,
  listContractsPage,
  updateContract as updateContractRow,
  type ContractListFilters,
} from './contractRepository.ts'
import { nextDocumentNumber } from './numbering.ts'
import { findProposalForAccount } from './proposalRepository.ts'
import type { CommercialScope } from './scope.ts'
import { assertContractTransition } from './transitions.ts'
import type { ContractStatus } from './types.ts'
import type { CreateContractInput, PatchContractInput } from './validation.ts'

/** A recorded signature time may not be in the future beyond small clock skew. */
const CLOCK_SKEW_MS = 5 * 60 * 1000

export async function listContracts(pool: Pool, scope: CommercialScope, filters: ContractListFilters, page: PageInput) {
  const result = await listContractsPage(pool, scope, filters, page)
  return { data: result.rows, meta: { page: page.page, limit: page.limit, total: result.total } }
}

export async function getContract(pool: Pool, scope: CommercialScope, id: string) {
  const contract = await getContractInScope(pool, id, scope)
  if (!contract) throw notFoundError('Contract not found.')
  return contract
}

export async function createContract(pool: Pool, scope: CommercialScope, input: CreateContractInput, actor: StaffActor) {
  const id = await withTransaction(pool, async (client) => {
    const account = await getAccountInScope(client, input.accountId, scope, 'FOR SHARE OF a')
    if (!account) throw validationError('accountId is not an accessible commercial account.')
    if (account.status !== 'ACTIVE') throw conflictError('Inactive accounts cannot receive new contracts.')
    if (input.proposalId) {
      const proposal = await findProposalForAccount(client, input.proposalId, account.id)
      if (!proposal) throw validationError('proposalId must reference a proposal for the same account.')
      if (proposal.status !== 'ACCEPTED') throw conflictError('Only an accepted proposal can be linked to a contract.')
    }
    const contractNumber = await nextDocumentNumber(client, 'CONTRACT')
    const contractId = await insertContract(client, {
      organizationId: account.organizationId,
      accountId: account.id,
      proposalId: input.proposalId,
      contractNumber,
      title: input.title,
      effectiveDate: input.effectiveDate,
      startDate: input.startDate,
      endDate: input.endDate,
      notes: input.notes,
      createdBy: actor.staffUserId,
    })
    await recordStaffAudit(client, actor, {
      action: 'CONTRACT_CREATED',
      resourceType: 'contract',
      resourceId: contractId,
      organizationId: account.organizationId,
      metadata: { contractNumber },
    })
    return contractId
  })
  return getContract(pool, scope, id)
}

export async function updateContract(
  pool: Pool,
  scope: CommercialScope,
  id: string,
  input: PatchContractInput,
  actor: StaffActor,
) {
  await withTransaction(pool, async (client) => {
    const contract = await getContractInScope(client, id, scope, 'FOR UPDATE OF c')
    if (!contract) throw notFoundError('Contract not found.')
    const changesTerms = Object.keys(input).some((key) => key !== 'notes')
    if (changesTerms && contract.status !== 'DRAFT') {
      throw conflictError('Only draft contracts can change terms. Internal notes can be updated at any time.')
    }
    const startDate = input.startDate === undefined ? contract.startDate : input.startDate
    const endDate = input.endDate === undefined ? contract.endDate : input.endDate
    if (startDate && endDate && endDate < startDate) throw validationError('The end date must not be before the start date.')
    await updateContractRow(client, id, input)
    await recordStaffAudit(client, actor, {
      action: 'CONTRACT_UPDATED',
      resourceType: 'contract',
      resourceId: id,
      organizationId: contract.organizationId,
      metadata: { contractNumber: contract.contractNumber, fields: Object.keys(input).sort().join(',') },
    })
  })
  return getContract(pool, scope, id)
}

export async function changeContractStatus(
  pool: Pool,
  scope: CommercialScope,
  id: string,
  input: { status: ContractStatus; signedAt?: string },
  actor: StaffActor,
) {
  if (input.signedAt && input.status !== 'ACTIVE') {
    throw validationError('A signing time applies only when a contract becomes active.')
  }
  if (input.signedAt && Date.parse(input.signedAt) > Date.now() + CLOCK_SKEW_MS) {
    throw validationError('The signing time cannot be in the future.')
  }
  await withTransaction(pool, async (client) => {
    const contract = await getContractInScope(client, id, scope, 'FOR UPDATE OF c')
    if (!contract) throw notFoundError('Contract not found.')
    assertContractTransition(contract.status, input.status)
    const fields: Record<string, unknown> = { status: input.status }
    if (input.status === 'ACTIVE') fields.signedAt = input.signedAt ?? new Date().toISOString()
    await updateContractRow(client, id, fields, { share: input.status === 'PENDING_SIGNATURE' })
    await recordStaffAudit(client, actor, {
      action: input.status === 'ACTIVE' ? 'CONTRACT_ACTIVATED' : 'CONTRACT_UPDATED',
      resourceType: 'contract',
      resourceId: id,
      organizationId: contract.organizationId,
      metadata: { contractNumber: contract.contractNumber, fromStatus: contract.status, toStatus: input.status },
    })
  })
  return getContract(pool, scope, id)
}
