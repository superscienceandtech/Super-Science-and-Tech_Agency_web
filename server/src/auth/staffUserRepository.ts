import type { Pool, PoolClient } from '../db/pool.ts'
import type { StaffStatus, StaffUser } from './domain.ts'

type Db = Pool | PoolClient

function mapStaffUser(row: Record<string, unknown>): StaffUser {
  return {
    id: String(row.id),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    displayName: String(row.display_name),
    status: row.status as StaffStatus,
    lastLoginAt: row.last_login_at ? new Date(String(row.last_login_at)).toISOString() : null,
  }
}

export async function insertStaffUser(
  db: Db,
  input: { email: string; passwordHash: string; displayName: string; status?: StaffStatus },
): Promise<StaffUser> {
  const result = await db.query(
    `INSERT INTO staff_users (email, password_hash, display_name, status)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [input.email, input.passwordHash, input.displayName, input.status ?? 'ACTIVE'],
  )
  return mapStaffUser(result.rows[0])
}

export async function findStaffUserByEmail(db: Db, email: string): Promise<StaffUser | undefined> {
  const result = await db.query('SELECT * FROM staff_users WHERE email = $1', [email])
  return result.rows[0] ? mapStaffUser(result.rows[0]) : undefined
}

export async function findStaffUserById(db: Db, id: string): Promise<StaffUser | undefined> {
  const result = await db.query('SELECT * FROM staff_users WHERE id = $1', [id])
  return result.rows[0] ? mapStaffUser(result.rows[0]) : undefined
}

export async function setStaffUserStatus(db: Db, id: string, status: StaffStatus): Promise<StaffUser | undefined> {
  const result = await db.query('UPDATE staff_users SET status = $2 WHERE id = $1 RETURNING *', [id, status])
  return result.rows[0] ? mapStaffUser(result.rows[0]) : undefined
}

export async function setLastLoginAt(db: Db, id: string, at: Date): Promise<void> {
  await db.query('UPDATE staff_users SET last_login_at = $2 WHERE id = $1', [id, at.toISOString()])
}
