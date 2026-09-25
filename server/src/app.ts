import cors from 'cors'
import express from 'express'
import type { AppEnv } from './config/env.ts'
import type { Pool } from './db/pool.ts'
import { healthController } from './controllers/healthController.ts'
import { asyncHandler } from './http/asyncHandler.ts'
import { errorHandler } from './middleware/errorHandler.ts'
import { httpLog } from './middleware/httpLog.ts'
import { createRateLimiter } from './middleware/rateLimit.ts'
import { requestId } from './middleware/requestId.ts'
import { createV1Router } from './routes/v1.ts'
import { HttpError } from './validation/errors.ts'

export type CreateAppOptions = {
  env: AppEnv
  pool: Pool
  inquiryRateMax?: number
}

export function createApp({ env, pool, inquiryRateMax = 20 }: CreateAppOptions) {
  const app = express()
  app.disable('x-powered-by')
  app.use(requestId)
  app.use(httpLog)
  app.use(
    cors({
      origin: env.corsOrigins.includes('*') ? true : env.corsOrigins,
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    }),
  )
  app.use(express.json({ limit: '32kb' }))
  app.use(createRateLimiter({ windowMs: 60_000, max: 120 }))

  app.get('/health', asyncHandler(healthController(pool)))
  app.use('/api/v1', createV1Router(pool, { inquiryRateMax }))

  app.use((req, _res, next) => {
    next(new HttpError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`))
  })
  app.use(errorHandler(env.NODE_ENV))
  return app
}
