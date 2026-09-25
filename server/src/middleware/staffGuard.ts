import type { NextFunction, Request, Response } from 'express'
import { HttpError } from '../validation/errors.ts'

export function staffGuard(enabled: boolean) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (enabled) {
      next()
      return
    }
    next(new HttpError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`))
  }
}
