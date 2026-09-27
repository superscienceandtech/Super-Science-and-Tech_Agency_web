import type { Pool, PoolClient } from '../db/pool.ts'
import type { Organization } from '../domain/types.ts'
import { mapOrganization } from './mappers.ts'

type Db = Pool | PoolClient

export async function insertOrganization(
  db: Db,
  input: { name: string; slug: string; status?: Organization['status']; timezone?: string },
): Promise<Organization> {
  const result = await db.query(
    `INSERT INTO organizations (name, slug, status, timezone)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [input.name, input.slug, input.status ?? 'ACTIVE', input.timezone ?? 'UTC'],
  )
  return mapOrganization(result.rows[0])
}

export async function updateOrganizationTimezone(db: Db, id: string, timezone: string): Promise<Organization | undefined> {
  const result = await db.query('UPDATE organizations SET timezone = $2 WHERE id = $1 RETURNING *', [id, timezone])
  return result.rows[0] ? mapOrganization(result.rows[0]) : undefined
}

/** An organization's timezone, for resolving single-organization analytics periods. */
export async function getOrganizationTimezone(db: Db, id: string): Promise<string | undefined> {
  const result = await db.query<{ timezone: string }>('SELECT timezone FROM organizations WHERE id = $1', [id])
  return result.rows[0]?.timezone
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

export type StaffMembership = {
  organizationId: string
  name: string
  slug: string
  status: Organization['status']
  accessible: boolean
  timezone: string
}

type MembershipRow = {
  staff_user_id: string
  organization_id: string
  name: string
  slug: string
  status: Organization['status']
  timezone: string
}

function mapMembership(row: MembershipRow): StaffMembership {
  return {
    organizationId: row.organization_id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    accessible: row.status === 'ACTIVE',
    timezone: row.timezone,
  }
}

const MEMBERSHIP_SELECT = `SELECT suo.staff_user_id, o.id AS organization_id, o.name, o.slug, o.status, o.timezone
  FROM staff_user_organizations suo
  JOIN organizations o ON o.id = suo.organization_id`

export async function listStaffMemberships(db: Db, staffUserId: string): Promise<StaffMembership[]> {
  const result = await db.query<MembershipRow>(
    `${MEMBERSHIP_SELECT} WHERE suo.staff_user_id = $1 ORDER BY o.name, o.id`,
    [staffUserId],
  )
  return result.rows.map(mapMembership)
}

export async function listMembershipsForStaffUsers(
  db: Db,
  staffUserIds: string[],
): Promise<Map<string, StaffMembership[]>> {
  const map = new Map<string, StaffMembership[]>()
  if (staffUserIds.length === 0) return map
  const result = await db.query<MembershipRow>(
    `${MEMBERSHIP_SELECT} WHERE suo.staff_user_id = ANY($1::uuid[]) ORDER BY o.name, o.id`,
    [staffUserIds],
  )
  for (const row of result.rows) {
    const list = map.get(row.staff_user_id) ?? []
    list.push(mapMembership(row))
    map.set(row.staff_user_id, list)
  }
  return map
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
