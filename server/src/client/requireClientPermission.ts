import type { NextFunction, Request, Response } from 'express'
import { log } from '../logging/logger.ts'
import { forbiddenError, unauthorizedError } from '../validation/errors.ts'
import type { ClientPermission } from './permissions.ts'

export function requireClientPermission(permission: ClientPermission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.client) {
      next(unauthorizedError())
      return
    }
    if (!req.clientGrants?.permissions.includes(permission)) {
      log('info', 'CLIENT_AUTHORIZATION_DENIED', {
        requestId: req.requestId,
        clientUserId: req.client.id,
        permission,
      })
      next(forbiddenError())
      return
    }
    next()
  }
}
