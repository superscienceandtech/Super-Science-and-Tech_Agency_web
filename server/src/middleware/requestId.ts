import type { NextFunction, Request, Response } from 'express'
import { randomUUID } from 'node:crypto'

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function requestId(req: Request, res: Response, next: NextFunction) {
  const incoming = typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : undefined
  const id = incoming && REQUEST_ID.test(incoming) ? incoming : randomUUID()
  req.requestId = id
  res.setHeader('x-request-id', id)
  next()
}
