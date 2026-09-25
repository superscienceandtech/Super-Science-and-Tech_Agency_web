import type { NextFunction, Request, Response } from 'express'
import type { AppEnv } from '../config/env.ts'
import type { Pool } from '../db/pool.ts'
import { readSessionToken } from '../auth/cookie.ts'
import { unauthorizedError } from '../validation/errors.ts'
import { authenticateClientToken, resolveClientContext } from './clientAuthService.ts'

export function requireClientAuth(pool: Pool, env: AppEnv) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = readSessionToken(req.headers.cookie, env.AUTH_CLIENT_COOKIE_NAME)
      const { user, session } = await authenticateClientToken(pool, env, token)
      const context = await resolveClientContext(pool, user, session)
      req.client = { id: user.id, email: user.email, name: user.name, status: user.status }
      req.clientSessionId = session.id
      req.clientOrganizationIds = context.organizationIds
      req.clientActiveOrganizationId = context.activeOrganizationId
      req.clientGrants = context.grants
      next()
    } catch (error) {
      next(error instanceof Error ? error : unauthorizedError())
    }
  }
}
