import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createTestApp, inquiryBody, json } from './helpers.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

test('POST /api/v1/project-inquiries persists an inquiry and lead', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody(),
  })
  assert.equal(response.status, 201)
  const data = response.body.data as { inquiryId: string; leadId: string; attachmentAccepted: boolean }
  assert.ok(data.inquiryId)
  assert.ok(data.leadId)
  assert.equal(data.attachmentAccepted, false)

  const lead = await json(ctx.app, { path: `/api/v1/leads/${data.leadId}` })
  assert.equal(lead.status, 200)
  assert.equal((lead.body.data as { status: string; email: string }).status, 'NEW')
  assert.equal((lead.body.data as { email: string }).email, 'ada@example.com')
})

test('POST /api/v1/project-inquiries rejects missing required fields', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: { email: 'ada@example.com', consent: true },
  })
  assert.equal(response.status, 400)
  assert.equal((response.body.error as { code: string }).code, 'VALIDATION_ERROR')
})

test('POST /api/v1/project-inquiries rejects a malformed email', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ email: 'not-an-email' }),
  })
  assert.equal(response.status, 400)
})

test('POST /api/v1/project-inquiries rejects a honeypot submission', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ website: 'https://spam.example' }),
  })
  assert.equal(response.status, 400)
})

test('POST /api/v1/project-inquiries rejects an oversized payload', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ problem: 'x'.repeat(40_000) }),
  })
  assert.ok(response.status === 400 || response.status === 413)
})

test('a second inquiry from the same email attaches to the open lead', async () => {
  const first = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ email: 'same@example.com' }),
  })
  const second = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ email: 'same@example.com', problem: 'A follow-up question.' }),
  })
  assert.equal(first.status, 201)
  assert.equal(second.status, 201)
  const firstLead = (first.body.data as { leadId: string }).leadId
  const secondLead = (second.body.data as { leadId: string }).leadId
  assert.equal(firstLead, secondLead)

  const activities = await json(ctx.app, { path: `/api/v1/leads/${firstLead}/activities` })
  assert.equal(activities.status, 200)
  assert.ok(((activities.body.data as unknown[]) ?? []).length >= 2)
})
