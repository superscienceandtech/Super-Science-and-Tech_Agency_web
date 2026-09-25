import assert from 'node:assert/strict'
import { test } from 'node:test'
import { briefToInquiryPayload, submitBrief, validateBrief } from './intake.ts'
import type { ProjectBrief } from './intake.ts'

const validBrief = (): ProjectBrief => ({
  name: 'Ada Lovelace',
  company: 'Analytical Engines',
  email: 'ada@example.com',
  type: 'Software',
  industry: 'Research',
  timeline: 'Exploratory',
  problem: 'Need a reliable calculation engine.',
  outcome: 'A working prototype.',
  currentSystem: 'Paper notes',
  capabilities: 'Software engineering',
  budget: 'Unknown',
  attachment: null,
  additional: '',
  consent: true,
})

test('validateBrief flags missing required fields', () => {
  const errors = validateBrief({
    ...validBrief(),
    name: '',
    email: 'not-an-email',
    type: '',
    problem: '',
    consent: false,
  })
  assert.ok(errors.name)
  assert.ok(errors.email)
  assert.ok(errors.type)
  assert.ok(errors.problem)
  assert.ok(errors.consent)
})

test('submitBrief stays on mailto when no endpoint is configured', async () => {
  const result = await submitBrief(validBrief(), { endpoint: '' })
  assert.equal(result.status, 'mailto')
  if (result.status === 'mailto') {
    assert.match(result.href, /^mailto:hello@superscience.tech/)
    assert.equal(result.attachmentOmitted, false)
  }
})

test('submitBrief reports success only after a 2xx API response', async () => {
  const result = await submitBrief(validBrief(), {
    endpoint: 'http://127.0.0.1:3001/api/v1/project-inquiries',
    fetchFn: async () => new Response(JSON.stringify({ data: { inquiryId: '1', leadId: '2' } }), { status: 201 }),
  })
  assert.deepEqual(result, { status: 'sent', attachmentOmitted: false })
})

test('submitBrief reports an API validation error without claiming receipt', async () => {
  const result = await submitBrief(validBrief(), {
    endpoint: 'http://127.0.0.1:3001/api/v1/project-inquiries',
    fetchFn: async () =>
      new Response(JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'The request body is invalid.' } }), {
        status: 400,
      }),
  })
  assert.equal(result.status, 'error')
  if (result.status === 'error') assert.match(result.message, /not recorded/i)
})

test('submitBrief reports a network failure without claiming receipt', async () => {
  const result = await submitBrief(validBrief(), {
    endpoint: 'http://127.0.0.1:3001/api/v1/project-inquiries',
    fetchFn: async () => {
      throw new TypeError('Failed to fetch')
    },
  })
  assert.equal(result.status, 'error')
  if (result.status === 'error') assert.match(result.message, /could not be reached/i)
})

test('briefToInquiryPayload never includes a file', () => {
  const payload = briefToInquiryPayload(validBrief())
  assert.equal('attachment' in payload, false)
  assert.equal(payload.website, '')
  assert.equal(payload.source, 'website')
})

test('submitBrief never claims receipt on a 500 with an HTML-looking body', async () => {
  const result = await submitBrief(validBrief(), {
    endpoint: 'http://127.0.0.1:3001/api/v1/project-inquiries',
    fetchFn: async () =>
      new Response('<script>alert(1)</script>', {
        status: 500,
        headers: { 'Content-Type': 'text/html' },
      }),
  })
  assert.equal(result.status, 'error')
  if (result.status === 'error') assert.match(result.message, /not recorded/i)
})
