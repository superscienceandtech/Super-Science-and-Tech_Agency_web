import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadConfig } from '../src/config/env.ts'
import { createApp } from '../src/app.ts'
import { createPool } from '../src/db/pool.ts'
import { json, TEST_SESSION_SECRET } from './helpers.ts'

test('health is degraded when the database cannot be reached', async () => {
  const env = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgres://sst:sst@127.0.0.1:59999/missing',
    CORS_ORIGIN: 'http://127.0.0.1:5173',
    AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
  })
  const pool = createPool(env.DATABASE_URL)
  const app = createApp({ env, pool })
  const response = await json(app, { path: '/health' })
  assert.equal(response.status, 503)
  assert.equal((response.body as { db?: string }).db, 'down')
  await pool.end()
})

test('unknown routes return a safe 404 contract', async () => {
  const env = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://sst:sst@127.0.0.1:5433/sst_crm_test',
    CORS_ORIGIN: 'http://127.0.0.1:5173',
    AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
  })
  const pool = createPool(env.DATABASE_URL)
  const app = createApp({ env, pool })
  const response = await json(app, { path: '/api/v1/does-not-exist' })
  assert.equal(response.status, 404)
  assert.equal((response.body.error as { code: string }).code, 'NOT_FOUND')
  assert.equal('stack' in (response.body.error as object), false)
  await pool.end()
})
