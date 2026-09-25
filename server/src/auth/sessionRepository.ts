import type { Pool, PoolClient } from '../db/pool.ts'
import type { StaffSession } from './domain.ts'

type Db = Pool | PoolClient

function mapSession(row: Record<string, unknown>): StaffSession {
  return {
    id: String(row.id),
    staffUserId: String(row.staff_user_id),
    tokenHash: String(row.token_hash),
    createdAt: new Date(String(row.created_at)).toISOString(),
    expiresAt: new Date(String(row.expires_at)).toISOString(),
    lastSeenAt: new Date(String(row.last_seen_at)).toISOString(),
    revokedAt: row.revoked_at ? new Date(String(row.revoked_at)).toISOString() : null,
  }
}

export async function insertSession(
  db: Db,
  input: { staffUserId: string; tokenHash: string; expiresAt: Date },
): Promise<StaffSession> {
  const result = await db.query(
    `INSERT INTO staff_sessions (staff_user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [input.staffUserId, input.tokenHash, input.expiresAt.toISOString()],
  )
  return mapSession(result.rows[0])
}

export async function findSessionByTokenHash(db: Db, tokenHash: string): Promise<StaffSession | undefined> {
  const result = await db.query('SELECT * FROM staff_sessions WHERE token_hash = $1', [tokenHash])
  return result.rows[0] ? mapSession(result.rows[0]) : undefined
}

export async function touchSession(db: Db, id: string, at: Date): Promise<void> {
  await db.query('UPDATE staff_sessions SET last_seen_at = $2 WHERE id = $1 AND revoked_at IS NULL', [
    id,
    at.toISOString(),
  ])
}

export async function revokeSession(db: Db, id: string, at: Date): Promise<void> {
  await db.query('UPDATE staff_sessions SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL', [
    id,
    at.toISOString(),
  ])
}

export async function expireSession(db: Db, id: string, expiresAt: Date): Promise<void> {
  await db.query('UPDATE staff_sessions SET expires_at = $2 WHERE id = $1', [id, expiresAt.toISOString()])
}

export async function revokeSessionsForStaffUser(db: Db, staffUserId: string, at: Date): Promise<number> {
  const result = await db.query(
    'UPDATE staff_sessions SET revoked_at = $2 WHERE staff_user_id = $1 AND revoked_at IS NULL',
    [staffUserId, at.toISOString()],
  )
  return result.rowCount ?? 0
}
