import type { Pool, PoolClient } from '../db/pool.ts'
import type { ClientStatus, ClientUser } from './domain.ts'

type Db = Pool | PoolClient

function mapClientUser(row: Record<string, unknown>): ClientUser {
  return {
    id: String(row.id),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
    email: String(row.email),
    name: String(row.name),
    passwordHash: String(row.password_hash),
    status: row.status as ClientStatus,
    lastLoginAt: row.last_login_at ? new Date(String(row.last_login_at)).toISOString() : null,
  }
}

export async function insertClientUser(
  db: Db,
  input: { email: string; passwordHash: string; name: string; status?: ClientStatus },
): Promise<ClientUser> {
  const result = await db.query(
    `INSERT INTO client_users (email, password_hash, name, status)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [input.email, input.passwordHash, input.name, input.status ?? 'ACTIVE'],
  )
  return mapClientUser(result.rows[0])
}

export async function findClientUserByEmail(db: Db, email: string): Promise<ClientUser | undefined> {
  const result = await db.query('SELECT * FROM client_users WHERE email = $1', [email])
  return result.rows[0] ? mapClientUser(result.rows[0]) : undefined
}

export async function findClientUserById(db: Db, id: string): Promise<ClientUser | undefined> {
  const result = await db.query('SELECT * FROM client_users WHERE id = $1', [id])
  return result.rows[0] ? mapClientUser(result.rows[0]) : undefined
}

export async function setClientLastLoginAt(db: Db, id: string, at: Date): Promise<void> {
  await db.query('UPDATE client_users SET last_login_at = $2 WHERE id = $1', [id, at.toISOString()])
}

export async function setClientPasswordHash(db: Db, id: string, passwordHash: string, at: Date): Promise<void> {
  await db.query('UPDATE client_users SET password_hash = $2, password_changed_at = $3 WHERE id = $1', [
    id,
    passwordHash,
    at.toISOString(),
  ])
}

export async function setClientUserStatus(db: Db, id: string, status: ClientStatus): Promise<ClientUser | undefined> {
  const result = await db.query('UPDATE client_users SET status = $2 WHERE id = $1 RETURNING *', [id, status])
  return result.rows[0] ? mapClientUser(result.rows[0]) : undefined
}
