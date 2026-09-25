import type { Pool, PoolClient } from '../db/pool.ts'
import type { ClientSession } from './domain.ts'

type Db = Pool | PoolClient

function mapClientSession(row: Record<string, unknown>): ClientSession {
  return {
    id: String(row.id),
    clientUserId: String(row.client_user_id),
    tokenHash: String(row.token_hash),
    createdAt: new Date(String(row.created_at)).toISOString(),
    expiresAt: new Date(String(row.expires_at)).toISOString(),
    lastSeenAt: new Date(String(row.last_seen_at)).toISOString(),
    revokedAt: row.revoked_at ? new Date(String(row.revoked_at)).toISOString() : null,
    activeOrganizationId: row.active_organization_id ? String(row.active_organization_id) : null,
  }
}

export async function insertClientSession(
  db: Db,
  input: { clientUserId: string; tokenHash: string; expiresAt: Date; activeOrganizationId?: string | null },
): Promise<ClientSession> {
  const result = await db.query(
    `INSERT INTO client_sessions (client_user_id, token_hash, expires_at, active_organization_id)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [input.clientUserId, input.tokenHash, input.expiresAt.toISOString(), input.activeOrganizationId ?? null],
  )
  return mapClientSession(result.rows[0])
}

export async function findClientSessionByTokenHash(db: Db, tokenHash: string): Promise<ClientSession | undefined> {
  const result = await db.query('SELECT * FROM client_sessions WHERE token_hash = $1', [tokenHash])
  return result.rows[0] ? mapClientSession(result.rows[0]) : undefined
}

export async function touchClientSession(db: Db, id: string, at: Date): Promise<void> {
  await db.query('UPDATE client_sessions SET last_seen_at = $2 WHERE id = $1 AND revoked_at IS NULL', [
    id,
    at.toISOString(),
  ])
}

export async function revokeAllClientSessions(db: Db, clientUserId: string, at: Date): Promise<void> {
  await db.query(
    'UPDATE client_sessions SET revoked_at = $2 WHERE client_user_id = $1 AND revoked_at IS NULL',
    [clientUserId, at.toISOString()],
  )
}

export async function revokeClientSession(db: Db, id: string, at: Date): Promise<void> {
  await db.query('UPDATE client_sessions SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL', [
    id,
    at.toISOString(),
  ])
}

export async function expireClientSession(db: Db, id: string, expiresAt: Date): Promise<void> {
  await db.query('UPDATE client_sessions SET expires_at = $2 WHERE id = $1', [id, expiresAt.toISOString()])
}

export async function setClientSessionOrganization(
  db: Db,
  id: string,
  organizationId: string | null,
): Promise<ClientSession | undefined> {
  const result = await db.query(
    `UPDATE client_sessions
     SET active_organization_id = $2
     WHERE id = $1 AND revoked_at IS NULL
     RETURNING *`,
    [id, organizationId],
  )
  return result.rows[0] ? mapClientSession(result.rows[0]) : undefined
}
