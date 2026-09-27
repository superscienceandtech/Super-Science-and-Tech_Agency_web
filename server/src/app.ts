import cors from 'cors'
import express from 'express'
import type { AppEnv } from './config/env.ts'
import type { Pool } from './db/pool.ts'
import { healthController } from './controllers/healthController.ts'
import { asyncHandler } from './http/asyncHandler.ts'
import { errorHandler } from './middleware/errorHandler.ts'
import { httpLog } from './middleware/httpLog.ts'
import { corsOriginOption, originGuard } from './middleware/originGuard.ts'
import { createRateLimiter } from './middleware/rateLimit.ts'
import { requestId } from './middleware/requestId.ts'
import { securityHeaders } from './middleware/securityHeaders.ts'
import { createPasswordResetDelivery, type PasswordResetDelivery } from './client/passwordResetDelivery.ts'
import { createV1Router } from './routes/v1.ts'
import { createStorageProvider } from './storage/factory.ts'
import type { StorageProvider } from './storage/types.ts'
import { HttpError } from './validation/errors.ts'

export type CreateAppOptions = {
  env: AppEnv
  pool: Pool
  storage?: StorageProvider
  inquiryRateMax?: number
  loginRateMax?: number
  supportWriteRateMax?: number
  analyticsWriteRateMax?: number
  passwordResetDelivery?: PasswordResetDelivery
}

export function createApp({
  env,
  pool,
  storage,
  inquiryRateMax = 20,
  loginRateMax = 10,
  supportWriteRateMax = 30,
  analyticsWriteRateMax = 30,
  passwordResetDelivery,
}: CreateAppOptions) {
  const resolvedStorage = storage ?? createStorageProvider(env)
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', env.TRUST_PROXY ? 1 : false)
  app.use(requestId)
  app.use(securityHeaders(env))
  app.use(httpLog)
  app.use(originGuard(env))
  app.use(
    cors({
      origin: corsOriginOption(env),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Accept', 'X-Request-Id'],
      maxAge: 600,
    }),
  )
  app.use(express.json({ limit: '32kb', strict: true }))
  app.use(createRateLimiter({ windowMs: 60_000, max: 120 }))

  app.get('/health', asyncHandler(healthController(pool)))
  app.use(
    '/api/v1',
    createV1Router(pool, env, {
      inquiryRateMax,
      loginRateMax,
      supportWriteRateMax,
      analyticsWriteRateMax,
      staffRoutesEnabled: env.STAFF_ROUTES_ENABLED,
      storage: resolvedStorage,
      passwordResetDelivery: passwordResetDelivery ?? createPasswordResetDelivery(env),
    }),
  )

  app.use((req, _res, next) => {
    next(new HttpError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`))
  })
  app.use(errorHandler(env.NODE_ENV))
  return app
}
