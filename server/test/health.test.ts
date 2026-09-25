import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createTestApp, json } from './helpers.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

test('GET /health reports database up', async () => {
  const response = await json(ctx.app, { path: '/health' })
  assert.equal(response.status, 200)
  assert.deepEqual(response.body, { status: 'ok', db: 'up' })
})

test('GET /api/v1/health reports database up', async () => {
  const response = await json(ctx.app, { path: '/api/v1/health' })
  assert.equal(response.status, 200)
  assert.equal((response.body as { db?: string }).db, 'up')
})
