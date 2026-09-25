import type { NextFunction, Request, Response } from 'express'
import { log } from '../logging/logger.ts'

export function httpLog(req: Request, res: Response, next: NextFunction) {
  const started = Date.now()
  res.on('finish', () => {
    log('info', 'request', {
      requestId: req.requestId,
      method: req.method,
      route: req.originalUrl.split('?')[0] ?? req.path,
      status: res.statusCode,
      durationMs: Date.now() - started,
    })
  })
  next()
}
