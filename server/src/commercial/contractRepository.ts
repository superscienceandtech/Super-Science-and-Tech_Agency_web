import type { Pool, PoolClient } from '../db/pool.ts'
import { containsPattern, pageSql, SqlWhere, type PageInput, type PageResult } from '../repositories/crmQuery.ts'
import { iso, isoOrNull, setClause } from './rows.ts'
import { addCommercialScope, type CommercialScope } from './scope.ts'
import type { Contract, ContractStatus } from './types.ts'

type Db = Pool | PoolClient

type ContractRow = {
  id: string
  created_at: Date
  updated_at: Date
  organization_id: string
  commercial_account_id: string
  account_name: string
  proposal_id: string | null
  proposal_number: string | null
  contract_number: string
  title: string
  status: ContractStatus
  effective_date: string | null
  start_date: string | null
  end_date: string | null
  signed_at: Date | null
  shared_at: Date | null
  notes: string | null
}

const CONTRACT_SELECT = `
  SELECT c.id, c.created_at, c.updated_at, c.organization_id, c.commercial_account_id, a.name AS account_name,
         c.proposal_id, p.proposal_number, c.contract_number, c.title, c.status,
         c.effective_date::text AS effective_date, c.start_date::text AS start_date, c.end_date::text AS end_date,
         c.signed_at, c.shared_at, c.notes
  FROM contracts c
  JOIN commercial_accounts a ON a.id = c.commercial_account_id
  LEFT JOIN proposals p ON p.id = c.proposal_id`

function mapContract(row: ContractRow): Contract {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    organizationId: row.organization_id,
    accountId: row.commercial_account_id,
    accountName: row.account_name,
    proposalId: row.proposal_id,
    proposalNumber: row.proposal_number,
    contractNumber: row.contract_number,
    title: row.title,
    status: row.status,
    effectiveDate: row.effective_date,
    startDate: row.start_date,
    endDate: row.end_date,
    signedAt: isoOrNull(row.signed_at),
    sharedAt: isoOrNull(row.shared_at),
    notes: row.notes,
  }
}

export type ContractListFilters = {
  q?: string
  status?: ContractStatus
  organizationId?: string
  accountId?: string
}

export async function listContractsPage(
  db: Db,
  scope: CommercialScope,
  filters: ContractListFilters,
  page: PageInput,
): Promise<PageResult<Contract>> {
  const where = new SqlWhere()
  addCommercialScope(where, scope, 'c.organization_id', filters.organizationId)
  if (filters.q) {
    const pattern = where.param(containsPattern(filters.q))
    where.add(`(c.title ILIKE ${pattern} ESCAPE '\\' OR c.contract_number ILIKE ${pattern} ESCAPE '\\' OR a.name ILIKE ${pattern} ESCAPE '\\')`)
  }
  if (filters.status) where.add(`c.status = ${where.param(filters.status)}`)
  if (filters.accountId) where.add(`c.commercial_account_id = ${where.param(filters.accountId)}::uuid`)
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM contracts c JOIN commercial_accounts a ON a.id = c.commercial_account_id ${where.toSql()}`,
    countParams,
  )
  const limit = pageSql(where, page)
  const result = await db.query<ContractRow>(
    `${CONTRACT_SELECT} ${where.toSql()} ORDER BY c.created_at DESC, c.id DESC ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapContract), total: Number(count.rows[0]?.total ?? 0) }
}

export async function getContractInScope(
  db: Db,
  id: string,
  scope: CommercialScope,
  lock: '' | 'FOR UPDATE OF c' = '',
): Promise<Contract | undefined> {
  const result = await db.query<ContractRow>(
    `${CONTRACT_SELECT} WHERE c.id = $1 AND c.organization_id = ANY($2::uuid[]) ${lock}`,
    [id, scope.organizationIds],
  )
  return result.rows[0] ? mapContract(result.rows[0]) : undefined
}

export async function insertContract(
  client: PoolClient,
  input: {
    organizationId: string
    accountId: string
    proposalId?: string
    contractNumber: string
    title: string
    effectiveDate?: string
    startDate?: string
    endDate?: string
    notes?: string
    createdBy: string
  },
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO contracts (
       organization_id, commercial_account_id, proposal_id, contract_number, title,
       effective_date, start_date, end_date, notes, created_by_staff_user_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      input.organizationId,
      input.accountId,
      input.proposalId ?? null,
      input.contractNumber,
      input.title,
      input.effectiveDate ?? null,
      input.startDate ?? null,
      input.endDate ?? null,
      input.notes ?? null,
      input.createdBy,
    ],
  )
  return result.rows[0].id
}

const CONTRACT_COLUMNS = {
  title: 'title',
  effectiveDate: 'effective_date',
  startDate: 'start_date',
  endDate: 'end_date',
  notes: 'notes',
  status: 'status',
  signedAt: 'signed_at',
}

export async function updateContract(
  client: PoolClient,
  id: string,
  fields: Record<string, unknown>,
  options: { share?: boolean } = {},
) {
  const params: unknown[] = []
  const sets = setClause(fields, CONTRACT_COLUMNS, params)
  if (options.share) sets.push('shared_at = now()')
  if (sets.length === 0) return
  params.push(id)
  await client.query(`UPDATE contracts SET ${sets.join(', ')} WHERE id = $${params.length}`, params)
}

export async function findContractForAccount(
  db: Db,
  contractId: string,
  accountId: string,
): Promise<{ id: string; status: ContractStatus } | undefined> {
  const result = await db.query<{ id: string; status: ContractStatus }>(
    'SELECT id, status FROM contracts WHERE id = $1 AND commercial_account_id = $2',
    [contractId, accountId],
  )
  return result.rows[0]
}
