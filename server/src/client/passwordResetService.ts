import { randomBytes } from 'node:crypto'
import type { AppEnv } from '../config/env.ts'
import type { Pool } from '../db/pool.ts'
import { recordAudit } from '../audit/audit.ts'
import { hashSessionToken } from '../auth/sessionToken.ts'
import { assertPasswordPolicy, hashPassword } from '../auth/password.ts'
import { HttpError, validationError } from '../validation/errors.ts'
import { normalizeClientEmail } from './domain.ts'
import { findClientUserByEmail, setClientPasswordHash } from './clientUserRepository.ts'
import { revokeAllClientSessions } from './clientSessionRepository.ts'
import type { PasswordResetDelivery } from './passwordResetDelivery.ts'

const RESET_TTL_MS = 30 * 60 * 1000

export function hashResetToken(token: string, secret: string) {
  return hashSessionToken(`client-reset:${token}`, secret)
}

export async function requestClientPasswordReset(
  pool: Pool,
  env: AppEnv,
  delivery: PasswordResetDelivery,
  emailInput: string,
  requestId?: string,
) {
  const email = normalizeClientEmail(emailInput)
  const user = await findClientUserByEmail(pool, email)
  const token = randomBytes(32).toString('base64url')
  if (user && user.status === 'ACTIVE') {
    const expiresAt = new Date(Date.now() + RESET_TTL_MS)
    await pool.query(
      `INSERT INTO client_password_resets (client_user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, hashResetToken(token, env.AUTH_SESSION_SECRET), expiresAt.toISOString()],
    )
    await delivery.deliver({ email: user.email, token })
    await recordAudit(pool, {
      actorType: 'CLIENT',
      actorId: user.id,
      action: 'CLIENT_PASSWORD_RESET_REQUESTED',
      outcome: 'SUCCESS',
      requestId,
      resourceType: 'client_user',
      resourceId: user.id,
    })
    return
  }
  await recordAudit(pool, {
    actorType: 'SYSTEM',
    action: 'CLIENT_PASSWORD_RESET_REQUESTED',
    outcome: 'SUCCESS',
    requestId,
    metadata: { matched: false },
  })
}

export async function confirmClientPasswordReset(
  pool: Pool,
  env: AppEnv,
  input: { token: string; password: string },
  requestId?: string,
) {
  const policy = assertPasswordPolicy(input.password)
  if (policy) throw validationError(policy)
  const tokenHash = hashResetToken(input.token, env.AUTH_SESSION_SECRET)
  const found = await pool.query<{ id: string; client_user_id: string; expires_at: Date; used_at: Date | null }>(
    `SELECT id, client_user_id, expires_at, used_at
     FROM client_password_resets
     WHERE token_hash = $1`,
    [tokenHash],
  )
  const row = found.rows[0]
  const expired = !row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()
  if (expired || !row) {
    await recordAudit(pool, {
      actorType: 'SYSTEM',
      action: 'CLIENT_PASSWORD_RESET_COMPLETED',
      outcome: 'FAILURE',
      requestId,
    })
    throw new HttpError(400, 'INVALID_RESET_TOKEN', 'This reset link is invalid or has expired.')
  }
  const now = new Date()
  const passwordHash = await hashPassword(input.password, env.NODE_ENV)
  await setClientPasswordHash(pool, row.client_user_id, passwordHash, now)
  await pool.query('UPDATE client_password_resets SET used_at = $2 WHERE id = $1 AND used_at IS NULL', [
    row.id,
    now.toISOString(),
  ])
  await revokeAllClientSessions(pool, row.client_user_id, now)
  await recordAudit(pool, {
    actorType: 'CLIENT',
    actorId: row.client_user_id,
    action: 'CLIENT_PASSWORD_RESET_COMPLETED',
    outcome: 'SUCCESS',
    requestId,
    resourceType: 'client_user',
    resourceId: row.client_user_id,
  })
}
