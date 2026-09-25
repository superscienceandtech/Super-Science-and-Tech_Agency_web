import type { NextFunction, Request, Response } from 'express'
import type { AppEnv } from '../config/env.ts'

/** JSON API policy. Does not apply to the Vite public site. */
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

export function securityHeaders(env: AppEnv) {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
    res.setHeader('Content-Security-Policy', API_CSP)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-DNS-Prefetch-Control', 'off')
    if (env.ENABLE_HSTS) {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains')
    }
    next()
  }
}
