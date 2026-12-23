import { recordStaffAudit, type StaffActor } from '../audit/staffAudit.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { conflictError, notFoundError, validationError } from '../validation/errors.ts'
import {
  accountHasPricedDocuments,
  findCompanyOrganization,
  getAccountInScope,
  insertAccount,
  listAccountsPage,
  updateAccount as updateAccountRow,
  type AccountListFilters,
} from './accountRepository.ts'
import { resolveAccountOrganization, type CommercialScope } from './scope.ts'
import type { CreateAccountInput, PatchAccountInput } from './validation.ts'

function isUniqueViolation(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && String(error.code) === '23505'
}

async function assertCompanyInOrganization(client: PoolClient, companyId: string, organizationId: string) {
  const companyOrganization = await findCompanyOrganization(client, companyId)
  if (companyOrganization !== organizationId) {
    throw validationError('companyId must reference a company in the same organization.')
  }
}

export async function listAccounts(pool: Pool, scope: CommercialScope, filters: AccountListFilters, page: PageInput) {
  const result = await listAccountsPage(pool, scope, filters, page)
  return { data: result.rows, meta: { page: page.page, limit: page.limit, total: result.total } }
}

export async function getAccount(pool: Pool, scope: CommercialScope, id: string) {
  const account = await getAccountInScope(pool, id, scope)
  if (!account) throw notFoundError('Commercial account not found.')
  return account
}

export async function createAccount(pool: Pool, scope: CommercialScope, input: CreateAccountInput, actor: StaffActor) {
  const organizationId = resolveAccountOrganization(scope, input.organizationId)
  const id = await withTransaction(pool, async (client) => {
    if (input.companyId) await assertCompanyInOrganization(client, input.companyId, organizationId)
    let accountId: string
    try {
      accountId = await insertAccount(client, {
        organizationId,
        companyId: input.companyId,
        name: input.name,
        billingEmail: input.billingEmail,
        billingAddress: input.billingAddress,
        currency: input.currency,
        createdBy: actor.staffUserId,
      })
    } catch (error) {
      if (isUniqueViolation(error)) throw conflictError('An account with this name already exists in the organization.')
      throw error
    }
    await recordStaffAudit(client, actor, {
      action: 'COMMERCIAL_ACCOUNT_CREATED',
      resourceType: 'commercial_account',
      resourceId: accountId,
      organizationId,
      metadata: { currency: input.currency },
    })
    return accountId
  })
  return getAccount(pool, scope, id)
}

export async function updateAccount(
  pool: Pool,
  scope: CommercialScope,
  id: string,
  input: PatchAccountInput,
  actor: StaffActor,
) {
  await withTransaction(pool, async (client) => {
    const account = await getAccountInScope(client, id, scope, 'FOR UPDATE OF a')
    if (!account) throw notFoundError('Commercial account not found.')
    if (input.companyId) await assertCompanyInOrganization(client, input.companyId, account.organizationId)
    if (input.currency && input.currency !== account.currency && (await accountHasPricedDocuments(client, id))) {
      throw conflictError('The currency cannot change after proposals or invoices exist for this account.')
    }
    try {
      await updateAccountRow(client, id, input)
    } catch (error) {
      if (isUniqueViolation(error)) throw conflictError('An account with this name already exists in the organization.')
      throw error
    }
    await recordStaffAudit(client, actor, {
      action: 'COMMERCIAL_ACCOUNT_UPDATED',
      resourceType: 'commercial_account',
      resourceId: id,
      organizationId: account.organizationId,
      metadata: {
        fields: Object.keys(input).sort().join(','),
        ...(input.status && input.status !== account.status ? { fromStatus: account.status, toStatus: input.status } : {}),
      },
    })
  })
  return getAccount(pool, scope, id)
}
