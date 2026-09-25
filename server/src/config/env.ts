import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { config as loadEnv } from 'dotenv'
import { z } from 'zod'
import { isLoopbackHost } from '../http/loopback.ts'

const root = resolve(import.meta.dirname, '../../..')
if (existsSync(resolve(root, '.env'))) loadEnv({ path: resolve(root, '.env') })
if (existsSync(resolve(root, '.env.local'))) loadEnv({ path: resolve(root, '.env.local'), override: true })
loadEnv({ path: resolve(import.meta.dirname, '../../.env') })

const booleanFlag = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined
    return value === 'true' || value === '1'
  })

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  API_HOST: z.string().default('127.0.0.1'),
  CORS_ORIGIN: z.string().min(1, 'CORS_ORIGIN is required'),
  STAFF_ROUTES_ENABLED: booleanFlag,
  ENABLE_HSTS: booleanFlag,
  TRUST_PROXY: booleanFlag,
})

export type AppEnv = Omit<z.infer<typeof EnvSchema>, 'STAFF_ROUTES_ENABLED' | 'ENABLE_HSTS' | 'TRUST_PROXY'> & {
  corsOrigins: string[]
  STAFF_ROUTES_ENABLED: boolean
  ENABLE_HSTS: boolean
  TRUST_PROXY: boolean
}

export function loadConfig(overrides: Partial<Record<keyof z.input<typeof EnvSchema>, string>> = {}): AppEnv {
  const parsed = EnvSchema.safeParse({
    NODE_ENV: overrides.NODE_ENV ?? process.env.NODE_ENV,
    DATABASE_URL: overrides.DATABASE_URL ?? process.env.DATABASE_URL,
    API_PORT: overrides.API_PORT ?? process.env.API_PORT,
    API_HOST: overrides.API_HOST ?? process.env.API_HOST,
    CORS_ORIGIN: overrides.CORS_ORIGIN ?? process.env.CORS_ORIGIN,
    STAFF_ROUTES_ENABLED: overrides.STAFF_ROUTES_ENABLED ?? process.env.STAFF_ROUTES_ENABLED,
    ENABLE_HSTS: overrides.ENABLE_HSTS ?? process.env.ENABLE_HSTS,
    TRUST_PROXY: overrides.TRUST_PROXY ?? process.env.TRUST_PROXY,
  })

  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
    throw new Error(`Invalid environment configuration. ${details}`)
  }

  const corsOrigins = parsed.data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  if (corsOrigins.length === 0) {
    throw new Error('Invalid environment configuration. CORS_ORIGIN must list at least one origin.')
  }

  if (parsed.data.NODE_ENV === 'production' && corsOrigins.includes('*')) {
    throw new Error('Invalid environment configuration. CORS_ORIGIN must not be * in production.')
  }

  const staffRoutesEnabled = parsed.data.STAFF_ROUTES_ENABLED ?? parsed.data.NODE_ENV !== 'production'
  const enableHsts = parsed.data.ENABLE_HSTS ?? false
  const trustProxy = parsed.data.TRUST_PROXY ?? false

  if (parsed.data.NODE_ENV === 'production' && staffRoutesEnabled && !isLoopbackHost(parsed.data.API_HOST)) {
    throw new Error(
      'Invalid environment configuration. STAFF_ROUTES_ENABLED cannot be true in production unless API_HOST is a loopback address.',
    )
  }

  return {
    ...parsed.data,
    corsOrigins,
    STAFF_ROUTES_ENABLED: staffRoutesEnabled,
    ENABLE_HSTS: enableHsts,
    TRUST_PROXY: trustProxy,
  }
}
