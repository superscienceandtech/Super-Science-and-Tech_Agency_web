import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { AppEnv } from '../config/env.ts'
import type { Pool } from '../db/pool.ts'
import { recordAudit } from '../audit/audit.ts'
import { hashSessionToken, createSessionToken } from '../auth/sessionToken.ts'
import { HttpError, unauthorizedError } from '../validation/errors.ts'
import { base32Encode, decryptSecret, encryptSecret, otpauthUrl, randomTotpSecret, verifyTotp } from './totp.ts'

const CHALLENGE_TTL_MS = 5 * 60 * 1000
const PENDING_TTL_MS = 10 * 60 * 1000

function material(env: AppEnv) {
  return env.MFA_ENCRYPTION_KEY || env.AUTH_SESSION_SECRET
}

function hashRecoveryCode(code: string, secret: string) {
  return hashSessionToken(`client-recovery:${code}`, secret)
}

export async function clientMfaEnabled(pool: Pool, clientUserId: string) {
  const result = await pool.query<{ enabled_at: Date | null }>(
    'SELECT enabled_at FROM client_mfa WHERE client_user_id = $1',
    [clientUserId],
  )
  return Boolean(result.rows[0]?.enabled_at)
}

export async function clientMfaStatus(pool: Pool, clientUserId: string) {
  return { enabled: await clientMfaEnabled(pool, clientUserId) }
}

export async function beginClientMfaSetup(pool: Pool, env: AppEnv, clientUserId: string, email: string) {
  const secret = randomTotpSecret()
  const ciphertext = encryptSecret(secret, material(env))
  await pool.query(
    `INSERT INTO client_mfa (client_user_id, pending_secret_ciphertext, pending_created_at)
     VALUES ($1, $2, now())
     ON CONFLICT (client_user_id) DO UPDATE
       SET pending_secret_ciphertext = EXCLUDED.pending_secret_ciphertext,
           pending_created_at = now()`,
    [clientUserId, ciphertext],
  )
  return {
    manualKey: base32Encode(secret),
    otpauthUrl: otpauthUrl(secret, email),
  }
}

export async function enableClientMfa(pool: Pool, env: AppEnv, clientUserId: string, code: string, requestId?: string) {
  const row = await pool.query<{ pending_secret_ciphertext: string | null; pending_created_at: Date | null }>(
    'SELECT pending_secret_ciphertext, pending_created_at FROM client_mfa WHERE client_user_id = $1',
    [clientUserId],
  )
  const pending = row.rows[0]
  const fresh =
    pending?.pending_secret_ciphertext &&
    pending.pending_created_at &&
    Date.now() - new Date(pending.pending_created_at).getTime() < PENDING_TTL_MS
  if (!fresh || !pending.pending_secret_ciphertext) {
    await recordAudit(pool, {
      actorType: 'CLIENT',
      actorId: clientUserId,
      action: 'CLIENT_MFA_FAILURE',
      outcome: 'FAILURE',
      requestId,
    })
    throw new HttpError(400, 'MFA_SETUP_EXPIRED', 'Start MFA setup again.')
  }
  const secret = decryptSecret(pending.pending_secret_ciphertext, material(env))
  if (!verifyTotp(secret, code)) {
    await recordAudit(pool, {
      actorType: 'CLIENT',
      actorId: clientUserId,
      action: 'CLIENT_MFA_FAILURE',
      outcome: 'FAILURE',
      requestId,
    })
    throw new HttpError(400, 'INVALID_MFA_CODE', 'That code is not valid.')
  }
  const codes = Array.from({ length: 8 }, () => randomBytes(5).toString('hex'))
  await pool.query(
    `UPDATE client_mfa
     SET enabled_secret_ciphertext = pending_secret_ciphertext,
         enabled_at = now(),
         pending_secret_ciphertext = NULL,
         pending_created_at = NULL
     WHERE client_user_id = $1`,
    [clientUserId],
  )
  await pool.query('DELETE FROM client_mfa_recovery_codes WHERE client_user_id = $1', [clientUserId])
  for (const codeValue of codes) {
    await pool.query(
      'INSERT INTO client_mfa_recovery_codes (client_user_id, code_hash) VALUES ($1, $2)',
      [clientUserId, hashRecoveryCode(codeValue, env.AUTH_SESSION_SECRET)],
    )
  }
  await recordAudit(pool, {
    actorType: 'CLIENT',
    actorId: clientUserId,
    action: 'CLIENT_MFA_ENABLED',
    outcome: 'SUCCESS',
    requestId,
    resourceType: 'client_user',
    resourceId: clientUserId,
  })
  return { recoveryCodes: codes }
}

async function secretForEnabled(pool: Pool, env: AppEnv, clientUserId: string) {
  const row = await pool.query<{ enabled_secret_ciphertext: string | null }>(
    'SELECT enabled_secret_ciphertext FROM client_mfa WHERE client_user_id = $1 AND enabled_at IS NOT NULL',
    [clientUserId],
  )
  const ciphertext = row.rows[0]?.enabled_secret_ciphertext
  if (!ciphertext) return undefined
  return decryptSecret(ciphertext, material(env))
}

async function consumeRecoveryCode(pool: Pool, env: AppEnv, clientUserId: string, code: string) {
  const hash = hashRecoveryCode(code.trim().toLowerCase(), env.AUTH_SESSION_SECRET)
  const found = await pool.query<{ id: string; code_hash: string }>(
    'SELECT id, code_hash FROM client_mfa_recovery_codes WHERE client_user_id = $1 AND used_at IS NULL',
    [clientUserId],
  )
  const match = found.rows.find((row) => {
    const left = Buffer.from(row.code_hash)
    const right = Buffer.from(hash)
    return left.length === right.length && timingSafeEqual(left, right)
  })
  if (!match) return false
  const updated = await pool.query(
    'UPDATE client_mfa_recovery_codes SET used_at = now() WHERE id = $1 AND used_at IS NULL',
    [match.id],
  )
  return (updated.rowCount ?? 0) > 0
}

export async function verifyClientMfaCode(pool: Pool, env: AppEnv, clientUserId: string, code: string) {
  const secret = await secretForEnabled(pool, env, clientUserId)
  if (!secret) return false
  if (verifyTotp(secret, code)) return true
  return consumeRecoveryCode(pool, env, clientUserId, code)
}

export async function disableClientMfa(pool: Pool, env: AppEnv, clientUserId: string, code: string, requestId?: string) {
  const ok = await verifyClientMfaCode(pool, env, clientUserId, code)
  if (!ok) {
    await recordAudit(pool, {
      actorType: 'CLIENT',
      actorId: clientUserId,
      action: 'CLIENT_MFA_FAILURE',
      outcome: 'FAILURE',
      requestId,
    })
    throw new HttpError(400, 'INVALID_MFA_CODE', 'That code is not valid.')
  }
  await pool.query('DELETE FROM client_mfa WHERE client_user_id = $1', [clientUserId])
  await pool.query('DELETE FROM client_mfa_recovery_codes WHERE client_user_id = $1', [clientUserId])
  await recordAudit(pool, {
    actorType: 'CLIENT',
    actorId: clientUserId,
    action: 'CLIENT_MFA_DISABLED',
    outcome: 'SUCCESS',
    requestId,
    resourceType: 'client_user',
    resourceId: clientUserId,
  })
}

export function hashMfaChallenge(token: string, secret: string) {
  return hashSessionToken(`client-mfa:${token}`, secret)
}

export async function createClientMfaChallenge(pool: Pool, env: AppEnv, clientUserId: string) {
  const token = createSessionToken()
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS)
  await pool.query(
    `INSERT INTO client_mfa_challenges (client_user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [clientUserId, hashMfaChallenge(token, env.AUTH_SESSION_SECRET), expiresAt.toISOString()],
  )
  return token
}

export async function consumeClientMfaChallenge(pool: Pool, env: AppEnv, token: string | undefined, code: string, requestId?: string) {
  if (!token) throw unauthorizedError()
  const found = await pool.query<{ id: string; client_user_id: string; expires_at: Date; used_at: Date | null }>(
    'SELECT id, client_user_id, expires_at, used_at FROM client_mfa_challenges WHERE token_hash = $1',
    [hashMfaChallenge(token, env.AUTH_SESSION_SECRET)],
  )
  const row = found.rows[0]
  if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
    await recordAudit(pool, {
      actorType: 'SYSTEM',
      action: 'CLIENT_MFA_FAILURE',
      outcome: 'FAILURE',
      requestId,
    })
    throw unauthorizedError()
  }
  const ok = await verifyClientMfaCode(pool, env, row.client_user_id, code)
  if (!ok) {
    await recordAudit(pool, {
      actorType: 'CLIENT',
      actorId: row.client_user_id,
      action: 'CLIENT_MFA_FAILURE',
      outcome: 'FAILURE',
      requestId,
    })
    throw new HttpError(401, 'INVALID_MFA_CODE', 'That code is not valid.')
  }
  await pool.query('UPDATE client_mfa_challenges SET used_at = now() WHERE id = $1 AND used_at IS NULL', [row.id])
  return row.client_user_id
}
