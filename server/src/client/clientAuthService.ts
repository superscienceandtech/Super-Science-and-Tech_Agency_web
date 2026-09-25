import type { AppEnv } from '../config/env.ts'
import type { Pool } from '../db/pool.ts'
import { log } from '../logging/logger.ts'
import { getOrganizationById } from '../repositories/organizationRepository.ts'
import { HttpError, unauthorizedError, validationError } from '../validation/errors.ts'
import { assertPasswordPolicy, dummyPasswordHash, hashPassword, verifyPassword } from '../auth/password.ts'
import { createSessionToken, sessionTokenLooksValid } from '../auth/sessionToken.ts'
import {
  findClientRoleIdByKey,
  insertClientOrganizationMembership,
  loadActiveClientOrganizationIds,
  loadClientGrantsForOrganization,
  listClientMemberships,
} from './clientAuthRepository.ts'
import {
  expireClientSession,
  findClientSessionByTokenHash,
  insertClientSession,
  revokeClientSession,
  setClientSessionOrganization,
  touchClientSession,
} from './clientSessionRepository.ts'
import {
  findClientUserByEmail,
  findClientUserById,
  insertClientUser,
  setClientLastLoginAt,
} from './clientUserRepository.ts'
import { normalizeClientEmail, toClientPublic, type ClientPublic, type ClientSession, type ClientUser } from './domain.ts'
import type { ClientRoleKey } from './roles.ts'
import { recordAudit } from '../audit/audit.ts'
import { clientMfaEnabled, createClientMfaChallenge } from './mfaService.ts'
import { hashClientSessionToken } from './sessionToken.ts'

export function invalidClientCredentialsError() {
  return new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.')
}

export async function createClientUser(
  pool: Pool,
  env: AppEnv,
  input: { email: string; password: string; name: string; organizationId: string; roleKey: ClientRoleKey },
) {
  const policy = assertPasswordPolicy(input.password)
  if (policy) throw validationError(policy)
  const email = normalizeClientEmail(input.email)
  if (await findClientUserByEmail(pool, email)) {
    throw validationError('A client user with this email already exists.')
  }
  const organization = await getOrganizationById(pool, input.organizationId)
  if (!organization) throw validationError('organizationId does not match an existing organization.')
  const roleId = await findClientRoleIdByKey(pool, input.roleKey)
  if (!roleId) throw validationError('Unknown client role.')
  const passwordHash = await hashPassword(input.password, env.NODE_ENV)
  const user = await insertClientUser(pool, {
    email,
    passwordHash,
    name: input.name.trim(),
  })
  await insertClientOrganizationMembership(pool, {
    clientUserId: user.id,
    organizationId: organization.id,
    roleId,
  })
  log('info', 'CLIENT_USER_CREATED', { clientUserId: user.id, organizationId: organization.id })
  return user
}

export async function loginClient(
  pool: Pool,
  env: AppEnv,
  input: { email: string; password: string },
  requestId?: string,
): Promise<
  | { mfaRequired: true; challengeToken: string }
  | { mfaRequired?: false; user: ClientPublic; token: string; session: ClientSession }
> {
  const email = normalizeClientEmail(input.email)
  const user = await findClientUserByEmail(pool, email)
  const hash = user?.passwordHash ?? (await dummyPasswordHash(env.NODE_ENV))
  const passwordOk = await verifyPassword(hash, input.password, env.NODE_ENV)

  if (!user || !passwordOk || user.status !== 'ACTIVE') {
    log('info', 'CLIENT_LOGIN_FAILURE', { requestId })
    await recordAudit(pool, {
      actorType: 'SYSTEM',
      action: 'CLIENT_LOGIN_FAILURE',
      outcome: 'FAILURE',
      requestId,
    })
    throw invalidClientCredentialsError()
  }

  if (await clientMfaEnabled(pool, user.id)) {
    const challengeToken = await createClientMfaChallenge(pool, env, user.id)
    return { mfaRequired: true, challengeToken }
  }

  const organizationIds = await loadActiveClientOrganizationIds(pool, user.id)
  const activeOrganizationId = organizationIds.length === 1 ? organizationIds[0] : null
  const token = createSessionToken()
  const tokenHash = hashClientSessionToken(token, env.AUTH_SESSION_SECRET)
  const expiresAt = new Date(Date.now() + env.AUTH_SESSION_TTL_SECONDS * 1000)
  const session = await insertClientSession(pool, {
    clientUserId: user.id,
    tokenHash,
    expiresAt,
    activeOrganizationId,
  })
  await setClientLastLoginAt(pool, user.id, new Date())
  log('info', 'CLIENT_LOGIN_SUCCESS', { requestId, clientUserId: user.id })
  await recordAudit(pool, {
    actorType: 'CLIENT',
    actorId: user.id,
    organizationId: activeOrganizationId,
    action: 'CLIENT_LOGIN_SUCCESS',
    outcome: 'SUCCESS',
    requestId,
    resourceType: 'client_user',
    resourceId: user.id,
  })
  return { user: toClientPublic(user), token, session }
}

export async function completeClientMfaLogin(pool: Pool, env: AppEnv, clientUserId: string, requestId?: string) {
  const user = await findClientUserById(pool, clientUserId)
  if (!user || user.status !== 'ACTIVE') throw unauthorizedError()
  const organizationIds = await loadActiveClientOrganizationIds(pool, user.id)
  const activeOrganizationId = organizationIds.length === 1 ? organizationIds[0] : null
  const token = createSessionToken()
  const tokenHash = hashClientSessionToken(token, env.AUTH_SESSION_SECRET)
  const expiresAt = new Date(Date.now() + env.AUTH_SESSION_TTL_SECONDS * 1000)
  const session = await insertClientSession(pool, {
    clientUserId: user.id,
    tokenHash,
    expiresAt,
    activeOrganizationId,
  })
  await setClientLastLoginAt(pool, user.id, new Date())
  await recordAudit(pool, {
    actorType: 'CLIENT',
    actorId: user.id,
    organizationId: activeOrganizationId,
    action: 'CLIENT_LOGIN_SUCCESS',
    outcome: 'SUCCESS',
    requestId,
    resourceType: 'client_user',
    resourceId: user.id,
    metadata: { mfa: true },
  })
  return { user: toClientPublic(user), token, session }
}

export async function logoutClient(pool: Pool, env: AppEnv, token: string | undefined, requestId?: string) {
  if (sessionTokenLooksValid(token)) {
    const session = await findClientSessionByTokenHash(pool, hashClientSessionToken(token, env.AUTH_SESSION_SECRET))
    if (session && !session.revokedAt) {
      await revokeClientSession(pool, session.id, new Date())
      log('info', 'CLIENT_LOGOUT', { requestId, clientUserId: session.clientUserId })
      await recordAudit(pool, {
        actorType: 'CLIENT',
        actorId: session.clientUserId,
        action: 'CLIENT_LOGOUT',
        outcome: 'SUCCESS',
        requestId,
        resourceType: 'client_session',
        resourceId: session.id,
      })
    }
  }
}

export type AuthenticatedClient = {
  user: ClientUser
  session: ClientSession
}

export async function authenticateClientToken(
  pool: Pool,
  env: AppEnv,
  token: string | undefined,
): Promise<AuthenticatedClient> {
  if (!sessionTokenLooksValid(token)) throw unauthorizedError()
  const session = await findClientSessionByTokenHash(pool, hashClientSessionToken(token, env.AUTH_SESSION_SECRET))
  if (!session || session.revokedAt) throw unauthorizedError()
  if (Date.parse(session.expiresAt) <= Date.now()) throw unauthorizedError()
  const user = await findClientUserById(pool, session.clientUserId)
  if (!user || user.status !== 'ACTIVE') throw unauthorizedError()
  await touchClientSession(pool, session.id, new Date())
  return { user, session }
}

export async function assignClientOrganization(
  pool: Pool,
  input: { clientUserId: string; organizationId: string; roleKey: ClientRoleKey },
) {
  const user = await findClientUserById(pool, input.clientUserId)
  if (!user) throw validationError('The client user does not exist.')
  const organization = await getOrganizationById(pool, input.organizationId)
  if (!organization) throw validationError('organizationId does not match an existing organization.')
  const roleId = await findClientRoleIdByKey(pool, input.roleKey)
  if (!roleId) throw validationError('Unknown client role.')
  try {
    await insertClientOrganizationMembership(pool, {
      clientUserId: user.id,
      organizationId: organization.id,
      roleId,
    })
  } catch (error) {
    const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
    if (code === '23505') throw validationError('That organization is already assigned.')
    throw error
  }
}

export async function selectClientOrganization(
  pool: Pool,
  sessionId: string,
  clientUserId: string,
  organizationId: string,
  requestId?: string,
) {
  const organization = await getOrganizationById(pool, organizationId)
  if (!organization || organization.status !== 'ACTIVE') {
    throw validationError('organizationId is not in your authorized scope.')
  }
  const organizationIds = await loadActiveClientOrganizationIds(pool, clientUserId)
  if (!organizationIds.includes(organizationId)) {
    throw validationError('organizationId is not in your authorized scope.')
  }
  const session = await setClientSessionOrganization(pool, sessionId, organizationId)
  if (!session) throw unauthorizedError()
  log('info', 'CLIENT_ORGANIZATION_SELECTED', {
    requestId,
    clientUserId,
    organizationId,
  })
  await recordAudit(pool, {
    actorType: 'CLIENT',
    actorId: clientUserId,
    organizationId,
    action: 'CLIENT_ORGANIZATION_SWITCH',
    outcome: 'SUCCESS',
    requestId,
    resourceType: 'organization',
    resourceId: organizationId,
  })
  return session
}

export async function resolveClientContext(pool: Pool, user: ClientUser, session: ClientSession) {
  const memberships = await listClientMemberships(pool, user.id)
  const organizationIds = memberships.filter((row) => row.status === 'ACTIVE').map((row) => row.organizationId)
  const activeOrganizationId =
    session.activeOrganizationId && organizationIds.includes(session.activeOrganizationId)
      ? session.activeOrganizationId
      : null
  const grants = activeOrganizationId
    ? await loadClientGrantsForOrganization(pool, user.id, activeOrganizationId)
    : { roles: [], permissions: [] }
  const activeOrganization = memberships.find((row) => row.organizationId === activeOrganizationId) ?? null
  return { memberships, organizationIds, activeOrganizationId, activeOrganization, grants }
}

export { expireClientSession }
