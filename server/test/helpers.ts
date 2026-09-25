import type { Express } from 'express'
import { loadConfig } from '../src/config/env.ts'
import { createApp } from '../src/app.ts'
import { createPool, type Pool } from '../src/db/pool.ts'
import { resetDatabase } from '../src/db/migrate.ts'

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://sst:sst@127.0.0.1:5433/sst_crm_test'

export { testDatabaseUrl }

export async function createTestApp(
  overrides: Parameters<typeof loadConfig>[0] = {},
  options: { inquiryRateMax?: number; reset?: boolean } = {},
): Promise<{ app: Express; pool: Pool }> {
  const env = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: testDatabaseUrl,
    API_PORT: '3001',
    CORS_ORIGIN: 'http://127.0.0.1:5173',
    ...overrides,
  })
  const pool = createPool(env.DATABASE_URL)
  if (options.reset !== false) await resetDatabase(pool)
  const app = createApp({ env, pool, inquiryRateMax: options.inquiryRateMax ?? 1000 })
  return { app, pool }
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
  options: { method?: string; path: string; body?: unknown; headers?: Record<string, string> },
): Promise<JsonResponse> {
  const { createServer } = await import('node:http')
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No test server address')
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${options.path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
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

export async function raw(
  app: Express,
  options: { method?: string; path: string; body?: string; headers?: Record<string, string> },
): Promise<JsonResponse> {
  const { createServer } = await import('node:http')
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No test server address')
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${options.path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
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
