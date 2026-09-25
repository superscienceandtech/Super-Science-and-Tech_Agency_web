import type { NextFunction, Request, Response } from 'express'
import type { AppEnv } from '../config/env.ts'
import type { Pool } from '../db/pool.ts'
import { unauthorizedError } from '../validation/errors.ts'
import { authenticateStaffToken } from './authService.ts'
import { loadStaffOrganizationIds } from './crmScope.ts'
import { readSessionToken } from './cookie.ts'

export function requireStaffAuth(pool: Pool, env: AppEnv) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = readSessionToken(req.headers.cookie, env.AUTH_COOKIE_NAME)
      const { user, session } = await authenticateStaffToken(pool, env, token)
      req.staff = { id: user.id, email: user.email, displayName: user.displayName, status: user.status }
      req.staffSessionId = session.id
      req.staffOrganizationIds = await loadStaffOrganizationIds(pool, user.id)
      next()
    } catch (error) {
      next(error instanceof Error ? error : unauthorizedError())
    }
  }
}
