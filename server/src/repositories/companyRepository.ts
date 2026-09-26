import { recordIsVisible, type CrmScope } from '../auth/crmScope.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import type { Company } from '../domain/types.ts'
import { addDateRange, addScope, containsPattern, pageSql, SqlWhere, type PageInput, type PageResult } from './crmQuery.ts'
import { mapCompany } from './mappers.ts'

type Db = Pool | PoolClient

export type CompanyListFilters = {
  q?: string
  organizationId?: string
  createdFrom?: string
  createdTo?: string
}

export async function listCompaniesPage(
  db: Db,
  scope: CrmScope,
  filters: CompanyListFilters,
  page: PageInput,
): Promise<PageResult<Company>> {
  const where = new SqlWhere()
  addScope(where, scope, 'co.organization_id', filters.organizationId)
  if (filters.q) where.add(`co.name ILIKE ${where.param(containsPattern(filters.q))} ESCAPE '\\'`)
  addDateRange(where, 'co.created_at', filters.createdFrom, filters.createdTo)
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM companies co ${where.toSql()}`,
    countParams,
  )
  const limit = pageSql(where, page)
  const result = await db.query(
    `SELECT co.* FROM companies co ${where.toSql()} ORDER BY co.created_at DESC, co.id DESC ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapCompany), total: Number(count.rows[0]?.total ?? 0) }
}

export async function countCompanies(db: Db, scope: CrmScope, organizationId: string | undefined): Promise<number> {
  const where = new SqlWhere()
  addScope(where, scope, 'co.organization_id', organizationId)
  const result = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM companies co ${where.toSql()}`,
    where.params,
  )
  return Number(result.rows[0]?.total ?? 0)
}

export async function getCompanyById(db: Db, id: string, scope?: CrmScope): Promise<Company | undefined> {
  const result = await db.query('SELECT * FROM companies WHERE id = $1', [id])
  const company = result.rows[0] ? mapCompany(result.rows[0]) : undefined
  if (!company) return undefined
  if (scope && !recordIsVisible(scope, company.organizationId)) {
    return undefined
  }
  return company
}

export async function findUnassignedCompanyByName(db: Db, name: string): Promise<Company | undefined> {
  const result = await db.query(
    `SELECT * FROM companies
     WHERE organization_id IS NULL AND lower(name) = lower($1)
     LIMIT 1`,
    [name],
  )
  return result.rows[0] ? mapCompany(result.rows[0]) : undefined
}

export async function insertCompany(
  db: Db,
  input: {
    name: string
    website?: string
    industry?: string
    size?: string
    country?: string
    notes?: string
    organizationId?: string | null
  },
): Promise<Company> {
  const result = await db.query(
    `INSERT INTO companies (name, website, industry, size, country, notes, organization_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      input.name,
      input.website ?? null,
      input.industry ?? null,
      input.size ?? null,
      input.country ?? null,
      input.notes ?? null,
      input.organizationId ?? null,
    ],
  )
  return mapCompany(result.rows[0])
}
