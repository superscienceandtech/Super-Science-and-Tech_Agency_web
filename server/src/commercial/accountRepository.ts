import type { Pool, PoolClient } from '../db/pool.ts'
import { containsPattern, pageSql, SqlWhere, type PageInput, type PageResult } from '../repositories/crmQuery.ts'
import { iso, setClause } from './rows.ts'
import { addCommercialScope, type CommercialScope } from './scope.ts'
import type { AccountStatus, CommercialAccount } from './types.ts'

type Db = Pool | PoolClient

type AccountRow = {
  id: string
  created_at: Date
  updated_at: Date
  organization_id: string
  company_id: string | null
  company_name: string | null
  name: string
  billing_email: string | null
  billing_address: string | null
  currency: string
  status: AccountStatus
}

const ACCOUNT_SELECT = `
  SELECT a.id, a.created_at, a.updated_at, a.organization_id, a.company_id, co.name AS company_name,
         a.name, a.billing_email, a.billing_address, a.currency, a.status
  FROM commercial_accounts a
  LEFT JOIN companies co ON co.id = a.company_id`

function mapAccount(row: AccountRow): CommercialAccount {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    organizationId: row.organization_id,
    companyId: row.company_id,
    companyName: row.company_name,
    name: row.name,
    billingEmail: row.billing_email,
    billingAddress: row.billing_address,
    currency: row.currency,
    status: row.status,
  }
}

export type AccountListFilters = {
  q?: string
  status?: AccountStatus
  organizationId?: string
  companyId?: string
}

export async function listAccountsPage(
  db: Db,
  scope: CommercialScope,
  filters: AccountListFilters,
  page: PageInput,
): Promise<PageResult<CommercialAccount>> {
  const where = new SqlWhere()
  addCommercialScope(where, scope, 'a.organization_id', filters.organizationId)
  if (filters.q) where.add(`a.name ILIKE ${where.param(containsPattern(filters.q))} ESCAPE '\\'`)
  if (filters.status) where.add(`a.status = ${where.param(filters.status)}`)
  if (filters.companyId) where.add(`a.company_id = ${where.param(filters.companyId)}::uuid`)
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM commercial_accounts a ${where.toSql()}`,
    countParams,
  )
  const limit = pageSql(where, page)
  const result = await db.query<AccountRow>(
    `${ACCOUNT_SELECT} ${where.toSql()} ORDER BY a.created_at DESC, a.id DESC ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapAccount), total: Number(count.rows[0]?.total ?? 0) }
}

export async function getAccountInScope(
  db: Db,
  id: string,
  scope: CommercialScope,
  lock: '' | 'FOR UPDATE OF a' | 'FOR SHARE OF a' = '',
): Promise<CommercialAccount | undefined> {
  const result = await db.query<AccountRow>(
    `${ACCOUNT_SELECT} WHERE a.id = $1 AND a.organization_id = ANY($2::uuid[]) ${lock}`,
    [id, scope.organizationIds],
  )
  return result.rows[0] ? mapAccount(result.rows[0]) : undefined
}

export async function findCompanyOrganization(db: Db, companyId: string): Promise<string | null | undefined> {
  const result = await db.query<{ organization_id: string | null }>('SELECT organization_id FROM companies WHERE id = $1', [
    companyId,
  ])
  return result.rows[0] ? result.rows[0].organization_id : undefined
}

export async function insertAccount(
  client: PoolClient,
  input: {
    organizationId: string
    companyId?: string
    name: string
    billingEmail?: string
    billingAddress?: string
    currency: string
    createdBy: string
  },
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO commercial_accounts (organization_id, company_id, name, billing_email, billing_address, currency, created_by_staff_user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      input.organizationId,
      input.companyId ?? null,
      input.name,
      input.billingEmail ?? null,
      input.billingAddress ?? null,
      input.currency,
      input.createdBy,
    ],
  )
  return result.rows[0].id
}

const ACCOUNT_COLUMNS = {
  name: 'name',
  companyId: 'company_id',
  billingEmail: 'billing_email',
  billingAddress: 'billing_address',
  currency: 'currency',
  status: 'status',
}

export async function updateAccount(client: PoolClient, id: string, fields: Record<string, unknown>) {
  const params: unknown[] = []
  const sets = setClause(fields, ACCOUNT_COLUMNS, params)
  if (sets.length === 0) return
  params.push(id)
  await client.query(`UPDATE commercial_accounts SET ${sets.join(', ')} WHERE id = $${params.length}`, params)
}

export async function accountHasPricedDocuments(db: Db, id: string): Promise<boolean> {
  const result = await db.query(
    `SELECT 1 FROM proposals WHERE commercial_account_id = $1
     UNION ALL SELECT 1 FROM invoices WHERE commercial_account_id = $1
     LIMIT 1`,
    [id],
  )
  return (result.rowCount ?? 0) > 0
}
