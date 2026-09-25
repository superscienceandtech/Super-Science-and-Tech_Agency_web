import type { Pool, PoolClient } from '../db/pool.ts'
import type { ClientOrganizationMembership } from './domain.ts'
import { isClientPermission, type ClientPermission } from './permissions.ts'
import { isClientRoleKey, type ClientRoleKey } from './roles.ts'

type Db = Pool | PoolClient

export type ClientGrants = {
  roles: ClientRoleKey[]
  permissions: ClientPermission[]
}

export async function findClientRoleIdByKey(db: Db, key: ClientRoleKey): Promise<string | undefined> {
  const result = await db.query<{ id: string }>('SELECT id FROM client_roles WHERE key = $1', [key])
  return result.rows[0]?.id
}

export async function insertClientOrganizationMembership(
  db: Db,
  input: { clientUserId: string; organizationId: string; roleId: string },
): Promise<void> {
  await db.query(
    `INSERT INTO client_user_organizations (client_user_id, organization_id, role_id)
     VALUES ($1, $2, $3)`,
    [input.clientUserId, input.organizationId, input.roleId],
  )
}

export async function clientHasOrganization(db: Db, clientUserId: string, organizationId: string): Promise<boolean> {
  const result = await db.query(
    'SELECT 1 FROM client_user_organizations WHERE client_user_id = $1 AND organization_id = $2',
    [clientUserId, organizationId],
  )
  return (result.rowCount ?? 0) > 0
}

export async function listClientMemberships(db: Db, clientUserId: string): Promise<ClientOrganizationMembership[]> {
  const result = await db.query<{
    organization_id: string
    name: string
    slug: string
    status: 'ACTIVE' | 'DISABLED'
    role_key: string
  }>(
    `SELECT o.id AS organization_id, o.name, o.slug, o.status, r.key AS role_key
     FROM client_user_organizations cuo
     JOIN organizations o ON o.id = cuo.organization_id
     JOIN client_roles r ON r.id = cuo.role_id
     WHERE cuo.client_user_id = $1
     ORDER BY o.slug`,
    [clientUserId],
  )
  return result.rows.map((row) => ({
    organizationId: row.organization_id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    role: row.role_key,
  }))
}

export async function loadActiveClientOrganizationIds(db: Db, clientUserId: string): Promise<string[]> {
  const result = await db.query<{ organization_id: string }>(
    `SELECT cuo.organization_id
     FROM client_user_organizations cuo
     JOIN organizations o ON o.id = cuo.organization_id
     WHERE cuo.client_user_id = $1 AND o.status = 'ACTIVE'
     ORDER BY o.slug`,
    [clientUserId],
  )
  return result.rows.map((row) => row.organization_id)
}

export async function loadClientGrantsForOrganization(
  db: Db,
  clientUserId: string,
  organizationId: string,
): Promise<ClientGrants> {
  const rolesResult = await db.query<{ key: string }>(
    `SELECT r.key
     FROM client_user_organizations cuo
     JOIN client_roles r ON r.id = cuo.role_id
     JOIN organizations o ON o.id = cuo.organization_id
     WHERE cuo.client_user_id = $1 AND cuo.organization_id = $2 AND o.status = 'ACTIVE'`,
    [clientUserId, organizationId],
  )
  const roles = rolesResult.rows.map((row) => row.key).filter(isClientRoleKey)

  const permissionsResult = await db.query<{ key: string }>(
    `SELECT DISTINCT p.key
     FROM client_user_organizations cuo
     JOIN client_role_permissions rp ON rp.role_id = cuo.role_id
     JOIN client_permissions p ON p.id = rp.permission_id
     JOIN organizations o ON o.id = cuo.organization_id
     WHERE cuo.client_user_id = $1 AND cuo.organization_id = $2 AND o.status = 'ACTIVE'
     ORDER BY p.key`,
    [clientUserId, organizationId],
  )
  const permissions = permissionsResult.rows.map((row) => row.key).filter(isClientPermission)
  return { roles, permissions }
}
