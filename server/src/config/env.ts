import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { config as loadEnv } from 'dotenv'
import { z } from 'zod'
import { isLoopbackHost } from '../http/loopback.ts'
import { DEFAULT_STORAGE_MAX_BYTES } from '../storage/content.ts'
import { defaultStorageLocalDir } from '../storage/paths.ts'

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
  AUTH_SESSION_SECRET: z.string().optional(),
  AUTH_SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(43_200),
  AUTH_COOKIE_NAME: z.string().min(1).default('sst_staff_session'),
  AUTH_CLIENT_COOKIE_NAME: z.string().min(1).default('sst_client_session'),
  AUTH_CLIENT_MFA_COOKIE_NAME: z.string().min(1).default('sst_client_mfa'),
  MFA_ENCRYPTION_KEY: z.string().optional(),
  AUTH_COOKIE_SECURE: booleanFlag,
  AUTH_COOKIE_SAMESITE: z.enum(['Lax', 'Strict', 'None']).default('Lax'),
  STORAGE_PROVIDER: z.enum(['memory', 'local', 's3']).optional(),
  STORAGE_BUCKET: z.string().min(1).optional(),
  STORAGE_REGION: z.string().min(1).optional(),
  STORAGE_ENDPOINT: z.string().min(1).optional(),
  STORAGE_ACCESS_KEY: z.string().min(1).optional(),
  STORAGE_SECRET_KEY: z.string().min(1).optional(),
  STORAGE_LOCAL_DIR: z.string().min(1).optional(),
  STORAGE_MAX_BYTES: z.coerce.number().int().positive().max(50 * 1024 * 1024).optional(),
  STORAGE_ALLOW_LOCAL: booleanFlag,
})

export type AppEnv = Omit<
  z.infer<typeof EnvSchema>,
  | 'STAFF_ROUTES_ENABLED'
  | 'ENABLE_HSTS'
  | 'TRUST_PROXY'
  | 'AUTH_COOKIE_SECURE'
  | 'AUTH_SESSION_SECRET'
  | 'STORAGE_PROVIDER'
  | 'STORAGE_LOCAL_DIR'
  | 'STORAGE_MAX_BYTES'
  | 'STORAGE_ALLOW_LOCAL'
  | 'MFA_ENCRYPTION_KEY'
> & {
  corsOrigins: string[]
  STAFF_ROUTES_ENABLED: boolean
  ENABLE_HSTS: boolean
  TRUST_PROXY: boolean
  AUTH_COOKIE_SECURE: boolean
  AUTH_SESSION_SECRET: string
  MFA_ENCRYPTION_KEY: string
  STORAGE_PROVIDER: 'memory' | 'local' | 's3'
  STORAGE_BUCKET: string
  STORAGE_REGION: string
  STORAGE_ENDPOINT: string
  STORAGE_ACCESS_KEY: string
  STORAGE_SECRET_KEY: string
  STORAGE_LOCAL_DIR: string
  STORAGE_MAX_BYTES: number
  STORAGE_ALLOW_LOCAL: boolean
  AUTH_CLIENT_MFA_COOKIE_NAME: string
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
    AUTH_SESSION_SECRET: overrides.AUTH_SESSION_SECRET ?? process.env.AUTH_SESSION_SECRET,
    AUTH_SESSION_TTL_SECONDS: overrides.AUTH_SESSION_TTL_SECONDS ?? process.env.AUTH_SESSION_TTL_SECONDS,
    AUTH_COOKIE_NAME: overrides.AUTH_COOKIE_NAME ?? process.env.AUTH_COOKIE_NAME,
    AUTH_CLIENT_COOKIE_NAME: overrides.AUTH_CLIENT_COOKIE_NAME ?? process.env.AUTH_CLIENT_COOKIE_NAME,
    AUTH_CLIENT_MFA_COOKIE_NAME: overrides.AUTH_CLIENT_MFA_COOKIE_NAME ?? process.env.AUTH_CLIENT_MFA_COOKIE_NAME,
    MFA_ENCRYPTION_KEY: overrides.MFA_ENCRYPTION_KEY ?? process.env.MFA_ENCRYPTION_KEY,
    AUTH_COOKIE_SECURE: overrides.AUTH_COOKIE_SECURE ?? process.env.AUTH_COOKIE_SECURE,
    AUTH_COOKIE_SAMESITE: overrides.AUTH_COOKIE_SAMESITE ?? process.env.AUTH_COOKIE_SAMESITE,
    STORAGE_PROVIDER: overrides.STORAGE_PROVIDER ?? process.env.STORAGE_PROVIDER,
    STORAGE_BUCKET: overrides.STORAGE_BUCKET ?? process.env.STORAGE_BUCKET,
    STORAGE_REGION: overrides.STORAGE_REGION ?? process.env.STORAGE_REGION,
    STORAGE_ENDPOINT: overrides.STORAGE_ENDPOINT ?? process.env.STORAGE_ENDPOINT,
    STORAGE_ACCESS_KEY: overrides.STORAGE_ACCESS_KEY ?? process.env.STORAGE_ACCESS_KEY,
    STORAGE_SECRET_KEY: overrides.STORAGE_SECRET_KEY ?? process.env.STORAGE_SECRET_KEY,
    STORAGE_LOCAL_DIR: overrides.STORAGE_LOCAL_DIR ?? process.env.STORAGE_LOCAL_DIR,
    STORAGE_MAX_BYTES: overrides.STORAGE_MAX_BYTES ?? process.env.STORAGE_MAX_BYTES,
    STORAGE_ALLOW_LOCAL: overrides.STORAGE_ALLOW_LOCAL ?? process.env.STORAGE_ALLOW_LOCAL,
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
  const cookieSecure = parsed.data.AUTH_COOKIE_SECURE ?? parsed.data.NODE_ENV === 'production'
  const sessionSecret = parsed.data.AUTH_SESSION_SECRET

  if (parsed.data.NODE_ENV === 'production' && staffRoutesEnabled && !isLoopbackHost(parsed.data.API_HOST)) {
    throw new Error(
      'Invalid environment configuration. STAFF_ROUTES_ENABLED cannot be true in production unless API_HOST is a loopback address.',
    )
  }

  if (!sessionSecret || sessionSecret.length < 32) {
    throw new Error('Invalid environment configuration. AUTH_SESSION_SECRET must be at least 32 characters.')
  }

  if (parsed.data.NODE_ENV === 'production' && !cookieSecure) {
    throw new Error('Invalid environment configuration. AUTH_COOKIE_SECURE must be true in production.')
  }

  if (parsed.data.AUTH_COOKIE_SAMESITE === 'None' && !cookieSecure) {
    throw new Error('Invalid environment configuration. SameSite=None requires AUTH_COOKIE_SECURE=true.')
  }

  if (parsed.data.AUTH_CLIENT_COOKIE_NAME === parsed.data.AUTH_COOKIE_NAME) {
    throw new Error('Invalid environment configuration. AUTH_CLIENT_COOKIE_NAME must differ from AUTH_COOKIE_NAME.')
  }
  if (
    parsed.data.AUTH_CLIENT_MFA_COOKIE_NAME === parsed.data.AUTH_COOKIE_NAME ||
    parsed.data.AUTH_CLIENT_MFA_COOKIE_NAME === parsed.data.AUTH_CLIENT_COOKIE_NAME
  ) {
    throw new Error('Invalid environment configuration. AUTH_CLIENT_MFA_COOKIE_NAME must be a distinct cookie.')
  }

  const storageProvider =
    parsed.data.STORAGE_PROVIDER ??
    (parsed.data.NODE_ENV === 'test' ? 'memory' : parsed.data.NODE_ENV === 'production' ? 's3' : 'local')
  const storageAllowLocal = parsed.data.STORAGE_ALLOW_LOCAL ?? false

  return {
    ...parsed.data,
    corsOrigins,
    STAFF_ROUTES_ENABLED: staffRoutesEnabled,
    ENABLE_HSTS: enableHsts,
    TRUST_PROXY: trustProxy,
    AUTH_COOKIE_SECURE: cookieSecure,
    AUTH_SESSION_SECRET: sessionSecret,
    MFA_ENCRYPTION_KEY: parsed.data.MFA_ENCRYPTION_KEY ?? '',
    STORAGE_PROVIDER: storageProvider,
    STORAGE_BUCKET: parsed.data.STORAGE_BUCKET ?? '',
    STORAGE_REGION: parsed.data.STORAGE_REGION ?? '',
    STORAGE_ENDPOINT: parsed.data.STORAGE_ENDPOINT ?? '',
    STORAGE_ACCESS_KEY: parsed.data.STORAGE_ACCESS_KEY ?? '',
    STORAGE_SECRET_KEY: parsed.data.STORAGE_SECRET_KEY ?? '',
    STORAGE_LOCAL_DIR: parsed.data.STORAGE_LOCAL_DIR ?? defaultStorageLocalDir(),
    STORAGE_MAX_BYTES: parsed.data.STORAGE_MAX_BYTES ?? DEFAULT_STORAGE_MAX_BYTES,
    STORAGE_ALLOW_LOCAL: storageAllowLocal,
  }
}
