import type { NextFunction, Request, Response } from 'express'
import { rateLimitError } from '../validation/errors.ts'

type Bucket = { count: number; resetAt: number }

const MAX_BUCKETS = 10_000

export function createRateLimiter(options: { windowMs: number; max: number }) {
  const buckets = new Map<string, Bucket>()

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now()
    if (buckets.size > MAX_BUCKETS) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key)
      }
    }

    const key = `${req.ip ?? 'unknown'}:${req.method}:${req.path}`
    const current = buckets.get(key)
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs })
      next()
      return
    }
    current.count += 1
    if (current.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000))
      res.setHeader('Retry-After', String(retryAfterSec))
      next(rateLimitError(retryAfterSec))
      return
    }
    next()
  }
}
