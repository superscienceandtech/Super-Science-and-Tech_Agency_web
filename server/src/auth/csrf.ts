import type { NextFunction, Request, Response } from 'express'
import type { AppEnv } from '../config/env.ts'
import { isAllowedOrigin } from '../middleware/originGuard.ts'
import { HttpError } from '../validation/errors.ts'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Cookie-authenticated mutations need more than SameSite=Lax.
 * Browser requests must send an allowed Origin. Non-browser clients (tests, curl)
 * may omit Origin; that is allowed and documented.
 */
export function requireTrustedMutation(env: AppEnv) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method)) {
      next()
      return
    }
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined
    if (origin && !isAllowedOrigin(origin, env)) {
      next(new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'The request origin is not allowed.'))
      return
    }
    next()
  }
}
