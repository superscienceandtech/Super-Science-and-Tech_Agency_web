import type { Pool, PoolClient } from '../db/pool.ts'
import { isPermission, type Permission } from './permissions.ts'
import { isRoleKey, type RoleKey } from './roles.ts'

type Db = Pool | PoolClient

export type StaffGrants = {
  roles: RoleKey[]
  permissions: Permission[]
}

export async function findRoleIdByKey(db: Db, key: RoleKey): Promise<string | undefined> {
  const result = await db.query<{ id: string }>('SELECT id FROM roles WHERE key = $1', [key])
  return result.rows[0]?.id
}

export async function loadStaffGrants(db: Db, staffUserId: string): Promise<StaffGrants> {
  const rolesResult = await db.query<{ key: string }>(
    `SELECT r.key
     FROM staff_user_roles sur
     JOIN roles r ON r.id = sur.role_id
     WHERE sur.staff_user_id = $1
     ORDER BY r.key`,
    [staffUserId],
  )
  const roles = rolesResult.rows.map((row) => row.key).filter(isRoleKey)

  const permissionsResult = await db.query<{ key: string }>(
    `SELECT DISTINCT p.key
     FROM staff_user_roles sur
     JOIN role_permissions rp ON rp.role_id = sur.role_id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE sur.staff_user_id = $1
     ORDER BY p.key`,
    [staffUserId],
  )
  const permissions = permissionsResult.rows.map((row) => row.key).filter(isPermission)
  return { roles, permissions }
}

export async function insertStaffUserRole(db: Db, staffUserId: string, roleId: string): Promise<void> {
  await db.query(
    `INSERT INTO staff_user_roles (staff_user_id, role_id)
     VALUES ($1, $2)`,
    [staffUserId, roleId],
  )
}

export async function staffUserHasRole(db: Db, staffUserId: string, roleId: string): Promise<boolean> {
  const result = await db.query(
    'SELECT 1 FROM staff_user_roles WHERE staff_user_id = $1 AND role_id = $2',
    [staffUserId, roleId],
  )
  return result.rowCount !== null && result.rowCount > 0
}
