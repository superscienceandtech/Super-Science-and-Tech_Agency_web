import { recordIsVisible, type CrmScope } from '../auth/crmScope.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import type { Company } from '../domain/types.ts'
import { mapCompany } from './mappers.ts'

type Db = Pool | PoolClient

export async function listCompanies(db: Db, scope: CrmScope): Promise<Company[]> {
  const result = await db.query(
    `SELECT * FROM companies
     WHERE organization_id IS NULL OR organization_id = ANY($1::uuid[])
     ORDER BY created_at DESC`,
    [scope.organizationIds],
  )
  return result.rows.map(mapCompany)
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
