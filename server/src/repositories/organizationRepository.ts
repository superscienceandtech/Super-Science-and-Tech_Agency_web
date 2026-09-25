import type { Pool, PoolClient } from '../db/pool.ts'
import type { Organization } from '../domain/types.ts'
import { mapOrganization } from './mappers.ts'

type Db = Pool | PoolClient

export async function insertOrganization(
  db: Db,
  input: { name: string; slug: string; status?: Organization['status'] },
): Promise<Organization> {
  const result = await db.query(
    `INSERT INTO organizations (name, slug, status)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [input.name, input.slug, input.status ?? 'ACTIVE'],
  )
  return mapOrganization(result.rows[0])
}

export async function getOrganizationById(db: Db, id: string): Promise<Organization | undefined> {
  const result = await db.query('SELECT * FROM organizations WHERE id = $1', [id])
  return result.rows[0] ? mapOrganization(result.rows[0]) : undefined
}

export async function getOrganizationBySlug(db: Db, slug: string): Promise<Organization | undefined> {
  const result = await db.query('SELECT * FROM organizations WHERE slug = $1', [slug])
  return result.rows[0] ? mapOrganization(result.rows[0]) : undefined
}

export async function listOrganizations(db: Db): Promise<Organization[]> {
  const result = await db.query('SELECT * FROM organizations ORDER BY slug')
  return result.rows.map(mapOrganization)
}

export async function listOrganizationsForStaff(db: Db, staffUserId: string): Promise<Organization[]> {
  const result = await db.query(
    `SELECT o.*
     FROM organizations o
     JOIN staff_user_organizations suo ON suo.organization_id = o.id
     WHERE suo.staff_user_id = $1 AND o.status = 'ACTIVE'
     ORDER BY o.slug`,
    [staffUserId],
  )
  return result.rows.map(mapOrganization)
}

export async function insertStaffOrganization(db: Db, staffUserId: string, organizationId: string): Promise<void> {
  await db.query(
    `INSERT INTO staff_user_organizations (staff_user_id, organization_id)
     VALUES ($1, $2)`,
    [staffUserId, organizationId],
  )
}

export async function deleteStaffOrganization(db: Db, staffUserId: string, organizationId: string): Promise<boolean> {
  const result = await db.query(
    'DELETE FROM staff_user_organizations WHERE staff_user_id = $1 AND organization_id = $2',
    [staffUserId, organizationId],
  )
  return (result.rowCount ?? 0) > 0
}

export async function staffHasOrganization(db: Db, staffUserId: string, organizationId: string): Promise<boolean> {
  const result = await db.query(
    'SELECT 1 FROM staff_user_organizations WHERE staff_user_id = $1 AND organization_id = $2',
    [staffUserId, organizationId],
  )
  return (result.rowCount ?? 0) > 0
}
