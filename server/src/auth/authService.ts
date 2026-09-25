import type { AppEnv } from '../config/env.ts'
import type { Pool } from '../db/pool.ts'
import { recordAudit } from '../audit/audit.ts'
import { log } from '../logging/logger.ts'
import { HttpError, unauthorizedError, validationError } from '../validation/errors.ts'
import { assertPasswordPolicy, dummyPasswordHash, hashPassword, verifyPassword } from './password.ts'
import { normalizeStaffEmail, toStaffPublic, type StaffPublic, type StaffSession, type StaffUser } from './domain.ts'
import { findStaffUserByEmail, findStaffUserById, insertStaffUser, setLastLoginAt } from './staffUserRepository.ts'
import { findSessionByTokenHash, insertSession, revokeSession, touchSession } from './sessionRepository.ts'
import { createSessionToken, hashSessionToken, sessionTokenLooksValid } from './sessionToken.ts'

export function invalidCredentialsError() {
  return new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.')
}

export async function createStaffUser(
  pool: Pool,
  env: AppEnv,
  input: { email: string; password: string; displayName: string },
) {
  const policy = assertPasswordPolicy(input.password)
  if (policy) throw validationError(policy)
  const email = normalizeStaffEmail(input.email)
  if (await findStaffUserByEmail(pool, email)) {
    throw validationError('A staff user with this email already exists.')
  }
  const passwordHash = await hashPassword(input.password, env.NODE_ENV)
  return insertStaffUser(pool, {
    email,
    passwordHash,
    displayName: input.displayName.trim(),
  })
}

export async function loginStaff(
  pool: Pool,
  env: AppEnv,
  input: { email: string; password: string },
  requestId?: string,
): Promise<{ user: StaffPublic; token: string; session: StaffSession }> {
  const email = normalizeStaffEmail(input.email)
  const user = await findStaffUserByEmail(pool, email)
  const hash = user?.passwordHash ?? (await dummyPasswordHash(env.NODE_ENV))
  const passwordOk = await verifyPassword(hash, input.password, env.NODE_ENV)

  if (!user || !passwordOk || user.status !== 'ACTIVE') {
    log('info', 'LOGIN_FAILURE', { requestId })
    await recordAudit(pool, {
      actorType: 'SYSTEM',
      action: 'STAFF_LOGIN_FAILURE',
      outcome: 'FAILURE',
      requestId,
    })
    throw invalidCredentialsError()
  }

  const token = createSessionToken()
  const tokenHash = hashSessionToken(token, env.AUTH_SESSION_SECRET)
  const expiresAt = new Date(Date.now() + env.AUTH_SESSION_TTL_SECONDS * 1000)
  const session = await insertSession(pool, { staffUserId: user.id, tokenHash, expiresAt })
  await setLastLoginAt(pool, user.id, new Date())
  log('info', 'LOGIN_SUCCESS', { requestId, staffUserId: user.id })
  await recordAudit(pool, {
    actorType: 'STAFF',
    actorId: user.id,
    action: 'STAFF_LOGIN_SUCCESS',
    outcome: 'SUCCESS',
    requestId,
    resourceType: 'staff_user',
    resourceId: user.id,
  })
  return { user: toStaffPublic(user), token, session }
}

export async function logoutStaff(pool: Pool, env: AppEnv, token: string | undefined, requestId?: string) {
  if (sessionTokenLooksValid(token)) {
    const session = await findSessionByTokenHash(pool, hashSessionToken(token, env.AUTH_SESSION_SECRET))
    if (session && !session.revokedAt) {
      await revokeSession(pool, session.id, new Date())
      log('info', 'LOGOUT', { requestId, staffUserId: session.staffUserId })
      await recordAudit(pool, {
        actorType: 'STAFF',
        actorId: session.staffUserId,
        action: 'STAFF_LOGOUT',
        outcome: 'SUCCESS',
        requestId,
        resourceType: 'staff_session',
        resourceId: session.id,
      })
    }
  }
}

export type AuthenticatedStaff = {
  user: StaffUser
  session: StaffSession
}

export async function authenticateStaffToken(
  pool: Pool,
  env: AppEnv,
  token: string | undefined,
): Promise<AuthenticatedStaff> {
  if (!sessionTokenLooksValid(token)) throw unauthorizedError()
  const session = await findSessionByTokenHash(pool, hashSessionToken(token, env.AUTH_SESSION_SECRET))
  if (!session || session.revokedAt) throw unauthorizedError()
  if (Date.parse(session.expiresAt) <= Date.now()) throw unauthorizedError()
  const user = await findStaffUserById(pool, session.staffUserId)
  if (!user || user.status !== 'ACTIVE') throw unauthorizedError()
  await touchSession(pool, session.id, new Date())
  return { user, session }
}
