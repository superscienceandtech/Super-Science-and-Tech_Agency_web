import type { Pool, PoolClient } from '../db/pool.ts'
import type { Company } from '../domain/types.ts'
import { mapCompany } from './mappers.ts'

type Db = Pool | PoolClient

export async function listCompanies(db: Db): Promise<Company[]> {
  const result = await db.query('SELECT * FROM companies ORDER BY created_at DESC')
  return result.rows.map(mapCompany)
}

export async function getCompanyById(db: Db, id: string): Promise<Company | undefined> {
  const result = await db.query('SELECT * FROM companies WHERE id = $1', [id])
  return result.rows[0] ? mapCompany(result.rows[0]) : undefined
}

export async function findCompanyByName(db: Db, name: string): Promise<Company | undefined> {
  const result = await db.query('SELECT * FROM companies WHERE lower(name) = lower($1) LIMIT 1', [name])
  return result.rows[0] ? mapCompany(result.rows[0]) : undefined
}

export async function insertCompany(
  db: Db,
  input: { name: string; website?: string; industry?: string; size?: string; country?: string; notes?: string },
): Promise<Company> {
  const result = await db.query(
    `INSERT INTO companies (name, website, industry, size, country, notes)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [input.name, input.website ?? null, input.industry ?? null, input.size ?? null, input.country ?? null, input.notes ?? null],
  )
  return mapCompany(result.rows[0])
}
