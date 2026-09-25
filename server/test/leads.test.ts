import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createTestApp, json } from './helpers.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

test('GET /api/v1/leads starts empty', async () => {
  const response = await json(ctx.app, { path: '/api/v1/leads' })
  assert.equal(response.status, 200)
  assert.deepEqual(response.body.data, [])
})

test('POST /api/v1/leads creates a lead that can be retrieved and updated', async () => {
  const created = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/leads',
    body: {
      name: 'Grace Hopper',
      email: 'grace@example.com',
      summary: 'Compiler research inquiry.',
      projectType: 'Research',
    },
  })
  assert.equal(created.status, 201)
  const id = (created.body.data as { id: string }).id

  const fetched = await json(ctx.app, { path: `/api/v1/leads/${id}` })
  assert.equal(fetched.status, 200)
  assert.equal((fetched.body.data as { email: string }).email, 'grace@example.com')

  const patched = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${id}`,
    body: { status: 'CONTACTED' },
  })
  assert.equal(patched.status, 200)
  assert.equal((patched.body.data as { status: string }).status, 'CONTACTED')

  const activities = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/leads/${id}/activities`,
    body: { type: 'NOTE', description: 'Called to schedule discovery.' },
  })
  assert.equal(activities.status, 201)

  const listed = await json(ctx.app, { path: `/api/v1/leads/${id}/activities` })
  assert.ok(((listed.body.data as unknown[]) ?? []).length >= 2)
})

test('GET /api/v1/leads/:id returns 404 for an unknown id', async () => {
  const response = await json(ctx.app, { path: '/api/v1/leads/11111111-1111-4111-8111-111111111111' })
  assert.equal(response.status, 404)
})

test('GET /api/v1/leads/:id rejects a malformed id', async () => {
  const response = await json(ctx.app, { path: '/api/v1/leads/not-a-uuid' })
  assert.equal(response.status, 400)
})

test('POST /api/v1/companies and contacts persist real records only', async () => {
  const company = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/companies',
    body: { name: 'Example Labs', industry: 'Research' },
  })
  assert.equal(company.status, 201)
  const companyId = (company.body.data as { id: string }).id

  const contact = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/contacts',
    body: { firstName: 'Alan', lastName: 'Kay', email: 'alan@example.com', companyId },
  })
  assert.equal(contact.status, 201)

  const companies = await json(ctx.app, { path: '/api/v1/companies' })
  assert.equal(((companies.body.data as unknown[]) ?? []).length, 1)
})

test('POST /api/v1/leads rejects an unknown companyId', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/leads',
    body: {
      name: 'Unknown Company Lead',
      email: 'lead@example.com',
      summary: 'Should fail.',
      companyId: '11111111-1111-4111-8111-111111111111',
    },
  })
  assert.equal(response.status, 400)
})
