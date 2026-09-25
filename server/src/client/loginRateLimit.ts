import type { NextFunction, Request, Response } from 'express'
import { rateLimitError } from '../validation/errors.ts'
import { normalizeClientEmail } from './domain.ts'

type Bucket = { count: number; resetAt: number }

export function createClientLoginRateLimiter(options: { windowMs: number; maxPerIp: number; maxPerEmail: number }) {
  const ipBuckets = new Map<string, Bucket>()
  const emailBuckets = new Map<string, Bucket>()

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now()
    const ip = req.ip ?? 'unknown'
    const rawEmail = typeof req.body?.email === 'string' ? normalizeClientEmail(req.body.email) : ''
    const emailKey = rawEmail || `unknown:${ip}`

    if (hit(ipBuckets, ip, now, options.windowMs, options.maxPerIp, res, next)) return
    if (hit(emailBuckets, emailKey, now, options.windowMs, options.maxPerEmail, res, next)) return
    next()
  }
}

function hit(
  buckets: Map<string, Bucket>,
  key: string,
  now: number,
  windowMs: number,
  max: number,
  res: Response,
  next: NextFunction,
) {
  const current = buckets.get(key)
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return false
  }
  current.count += 1
  if (current.count > max) {
    const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000))
    res.setHeader('Retry-After', String(retryAfterSec))
    next(rateLimitError(retryAfterSec))
    return true
  }
  return false
}
