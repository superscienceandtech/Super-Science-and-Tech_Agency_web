import type { NextFunction, Request, Response } from 'express'
import type { AppEnv } from '../config/env.ts'
import { originNotAllowedError } from '../validation/errors.ts'

export function isAllowedOrigin(origin: string | undefined, env: AppEnv): boolean {
  if (!origin) return true
  if (env.corsOrigins.includes('*') && env.NODE_ENV !== 'production') return true
  return env.corsOrigins.includes(origin)
}

export function originGuard(env: AppEnv) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined
    if (!isAllowedOrigin(origin, env)) {
      next(originNotAllowedError())
      return
    }
    next()
  }
}

export function corsOriginOption(env: AppEnv) {
  if (env.corsOrigins.includes('*') && env.NODE_ENV !== 'production') return true
  return (origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void) => {
    callback(null, isAllowedOrigin(origin, env))
  }
}
