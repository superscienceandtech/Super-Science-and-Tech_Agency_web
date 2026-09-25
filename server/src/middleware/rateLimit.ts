import type { NextFunction, Request, Response } from 'express'
import { rateLimitError } from '../validation/errors.ts'

type Bucket = { count: number; resetAt: number }

export function createRateLimiter(options: { windowMs: number; max: number }) {
  const buckets = new Map<string, Bucket>()

  return (req: Request, _res: Response, next: NextFunction) => {
    const now = Date.now()
    const key = `${req.ip ?? 'unknown'}:${req.method}:${req.path}`
    const current = buckets.get(key)
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs })
      next()
      return
    }
    current.count += 1
    if (current.count > options.max) {
      next(rateLimitError())
      return
    }
    next()
  }
}
