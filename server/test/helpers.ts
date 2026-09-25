import type { Express } from 'express'
import { createStaffUser } from '../src/auth/authService.ts'
import { assignStaffRole } from '../src/auth/authorization.ts'
import type { RoleKey } from '../src/auth/roles.ts'
import { findStaffUserByEmail } from '../src/auth/staffUserRepository.ts'
import { createClientUser } from '../src/client/clientAuthService.ts'
import type { ClientRoleKey } from '../src/client/roles.ts'
import { loadConfig } from '../src/config/env.ts'
import { createApp } from '../src/app.ts'
import { createPool, type Pool } from '../src/db/pool.ts'
import { resetDatabase } from '../src/db/migrate.ts'
import { MemoryStorageProvider } from '../src/storage/memoryProvider.ts'

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://sst:sst@127.0.0.1:5433/sst_crm_test'

export { testDatabaseUrl }

export const TEST_STAFF_EMAIL = 'staff@example.com'
export const TEST_STAFF_PASSWORD = 'test-staff-passphrase'
export const TEST_SESSION_SECRET = 'test-session-secret-not-for-production-use'
export const TEST_CLIENT_PASSWORD = 'test-client-passphrase'
export const TEST_CLIENT_COOKIE_NAME = 'sst_client_session'

const defaultCookies = new WeakMap<Express, string>()

export async function createTestApp(
  overrides: Parameters<typeof loadConfig>[0] = {},
  options: { inquiryRateMax?: number; loginRateMax?: number; reset?: boolean; authenticate?: boolean } = {},
): Promise<{ app: Express; pool: Pool; cookie: string; storage: MemoryStorageProvider }> {
  const env = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: testDatabaseUrl,
    API_PORT: '3001',
    CORS_ORIGIN: 'http://127.0.0.1:5173',
    AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
    AUTH_COOKIE_SECURE: 'false',
    AUTH_COOKIE_SAMESITE: 'Lax',
    ...overrides,
  })
  const pool = createPool(env.DATABASE_URL)
  if (options.reset !== false) await resetDatabase(pool)
  const storage = new MemoryStorageProvider()
  const app = createApp({
    env,
    pool,
    storage,
    inquiryRateMax: options.inquiryRateMax ?? 1000,
    loginRateMax: options.loginRateMax ?? 1000,
  })

  let cookie = ''
  if (options.authenticate !== false) {
    cookie = await authenticateTestStaff(app, pool, env)
    defaultCookies.set(app, cookie)
  }
  return { app, pool, cookie, storage }
}

export async function authenticateTestStaff(
  app: Express,
  pool: Pool,
  env: ReturnType<typeof loadConfig>,
  input: { email?: string; password?: string; displayName?: string } = {},
) {
  const email = input.email ?? TEST_STAFF_EMAIL
  const password = input.password ?? TEST_STAFF_PASSWORD
  if (!(await findStaffUserByEmail(pool, email))) {
    const user = await createStaffUser(pool, env, {
      email,
      password,
      displayName: input.displayName ?? 'Test Staff',
    })
    await assignStaffRole(pool, { staffUserId: user.id, roleKey: 'ADMIN' })
  }
  const response = await json(app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email, password },
    cookie: '',
  })
  if (response.status !== 200) throw new Error(`Test login failed with ${response.status}`)
  return cookieFrom(response.headers) ?? ''
}

export async function createClientWithMembership(
  pool: Pool,
  env: ReturnType<typeof loadConfig>,
  input: {
    email: string
    password: string
    name: string
    organizationId: string
    role: ClientRoleKey
  },
) {
  return createClientUser(pool, env, {
    email: input.email,
    password: input.password,
    name: input.name,
    organizationId: input.organizationId,
    roleKey: input.role,
  })
}

export async function createStaffWithRole(
  pool: Pool,
  env: ReturnType<typeof loadConfig>,
  input: { email: string; password: string; displayName: string; role: RoleKey },
) {
  const user = await createStaffUser(pool, env, {
    email: input.email,
    password: input.password,
    displayName: input.displayName,
  })
  await assignStaffRole(pool, { staffUserId: user.id, roleKey: input.role })
  return user
}

export function inquiryBody(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    company: 'Analytical Engines',
    projectType: 'Software',
    industry: 'Research',
    timeline: 'Exploratory',
    problem: 'Need a reliable calculation engine.',
    consent: true,
    source: 'website',
    formStartedAt: Date.now() - 5000,
    ...overrides,
  }
}

export type JsonResponse = {
  status: number
  body: Record<string, unknown>
  headers: Headers
}

export async function json(
  app: Express,
  options: {
    method?: string
    path: string
    body?: unknown
    headers?: Record<string, string>
    cookie?: string
  },
): Promise<JsonResponse> {
  const { createServer } = await import('node:http')
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No test server address')
  const cookie = options.cookie === undefined ? defaultCookies.get(app) : options.cookie
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${options.path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
    const text = await response.text()
    return {
      status: response.status,
      body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
      headers: response.headers,
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  }
}

export async function binary(
  app: Express,
  options: { method?: string; path: string; cookie?: string; headers?: Record<string, string> },
): Promise<{ status: number; body: Buffer; headers: Headers; text: string }> {
  const { createServer } = await import('node:http')
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No test server address')
  const cookie = options.cookie === undefined ? defaultCookies.get(app) : options.cookie
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${options.path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: '*/*',
        ...(cookie ? { Cookie: cookie } : {}),
        ...options.headers,
      },
    })
    const body = Buffer.from(await response.arrayBuffer())
    return { status: response.status, body, headers: response.headers, text: body.toString('utf8') }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  }
}

export async function raw(
  app: Express,
  options: { method?: string; path: string; body?: string; headers?: Record<string, string>; cookie?: string },
): Promise<JsonResponse> {
  const { createServer } = await import('node:http')
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No test server address')
  const cookie = options.cookie === undefined ? defaultCookies.get(app) : options.cookie
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${options.path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
        ...options.headers,
      },
      body: options.body,
    })
    const text = await response.text()
    let body: Record<string, unknown> = {}
    if (text) {
      try {
        body = JSON.parse(text) as Record<string, unknown>
      } catch {
        body = { raw: text }
      }
    }
    return { status: response.status, body, headers: response.headers }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  }
}

export function cookieFrom(headers: Headers, name = 'sst_staff_session') {
  const lines = headers.getSetCookie?.() ?? []
  const match = lines.find((line) => line.startsWith(`${name}=`))
  if (!match) return undefined
  return match.split(';')[0]
}

export function cookieAttributes(headers: Headers, name = 'sst_staff_session') {
  const lines = headers.getSetCookie?.() ?? []
  return lines.find((line) => line.startsWith(`${name}=`))
}
