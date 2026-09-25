import type { NextFunction, Request, Response } from 'express'
import { log } from '../logging/logger.ts'
import { HttpError } from '../validation/errors.ts'

export function errorHandler(env: string) {
  return (error: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      })
      return
    }

    const isPayload = typeof error === 'object' && error !== null && 'type' in error && error.type === 'entity.too.large'
    if (isPayload) {
      res.status(413).json({
        error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' },
      })
      return
    }

    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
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
    })

    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: env === 'production' ? 'An unexpected error occurred.' : error instanceof Error ? error.message : 'Unknown error',
      },
    })
  }
}
