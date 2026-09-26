import type { NextFunction, Request, Response } from 'express'
import { log } from '../logging/logger.ts'
import { HttpError } from '../validation/errors.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function errorHandler(env: string) {
  return (error: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof HttpError) {
      if (error.status === 429 && isRecord(error.details) && typeof error.details.retryAfterSec === 'number') {
        res.setHeader('Retry-After', String(error.details.retryAfterSec))
      }
      res.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      })
      return
    }

    const type = isRecord(error) && 'type' in error ? String(error.type) : ''
    if (type === 'entity.too.large') {
      res.status(413).json({
        error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' },
      })
      return
    }
    if (type === 'entity.parse.failed' || error instanceof SyntaxError) {
      res.status(400).json({
        error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' },
      })
      return
    }

    const code = isRecord(error) && 'code' in error ? String(error.code) : ''
    if (code === '23505') {
      res.status(409).json({
        error: { code: 'CONFLICT', message: 'The request conflicts with stored records.' },
      })
      return
    }
    if (code.startsWith('23')) {
      res.status(400).json({
        error: { code: 'CONSTRAINT_VIOLATION', message: 'The request conflicts with stored records.' },
      })
      return
    }
    if (code === 'ECONNREFUSED' || code.startsWith('08') || code === '57P01') {
      res.status(503).json({
        error: { code: 'DATABASE_UNAVAILABLE', message: 'The service is temporarily unavailable.' },
      })
      return
    }

    log('error', 'unhandled_error', {
      requestId: req.requestId,
      route: req.originalUrl.split('?')[0] ?? req.path,
      status: 500,
      errorName: error instanceof Error ? error.name : typeof error,
      ...(env === 'production' || !(error instanceof Error) ? {} : { errorMessage: error.message.slice(0, 500) }),
    })

    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
    })
  }
}
