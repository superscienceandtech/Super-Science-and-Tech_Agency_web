import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { assignClientOrganization } from '../src/client/clientAuthService.ts'
import { loadConfig } from '../src/config/env.ts'
import {
  TEST_CLIENT_COOKIE_NAME,
  TEST_CLIENT_PASSWORD,
  TEST_SESSION_SECRET,
  TEST_STAFF_PASSWORD,
  cookieFrom,
  createClientWithMembership,
  createStaffWithRole,
  createTestApp,
  json,
  testDatabaseUrl,
} from './helpers.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

const env = loadConfig({
  NODE_ENV: 'test',
  DATABASE_URL: testDatabaseUrl,
  CORS_ORIGIN: 'http://127.0.0.1:5173',
  AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
  AUTH_COOKIE_SECURE: 'false',
})

type Body = Record<string, unknown>
type Doc = Body & { id: string }

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
const INTERNAL_NOTE = 'Internal margin note: do not share'
const PROVIDER_REFERENCE = 'BANK-REF-INTERNAL-991'

async function createOrg(name: string, slug: string) {
  const response = await json(ctx.app, { method: 'POST', path: '/api/v1/organizations', body: { name, slug } })
  assert.equal(response.status, 201)
  return response.body.data as { id: string }
}

async function staffIn(email: string, organizationId: string) {
  const user = await createStaffWithRole(ctx.pool, env, { email, password: TEST_STAFF_PASSWORD, displayName: email, role: 'MANAGER' })
  const assigned = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/staff/users/${user.id}/organizations`,
    body: { organizationId },
  })
  assert.equal(assigned.status, 204)
  const login = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email, password: TEST_STAFF_PASSWORD },
    cookie: '',
  })
  assert.equal(login.status, 200)
  const cookie = cookieFrom(login.headers)
  assert.ok(cookie)
  return cookie
}

async function loginClient(email: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/login',
    body: { email, password: TEST_CLIENT_PASSWORD },
    cookie: '',
  })
  assert.equal(response.status, 200)
  const cookie = cookieFrom(response.headers, TEST_CLIENT_COOKIE_NAME)
  assert.ok(cookie)
  return cookie
}

const staffCall = async (cookie: string, method: string, path: string, body?: unknown) => {
  const response = await json(ctx.app, { method, path: `/api/v1/commercial${path}`, body, cookie })
  assert.ok(response.status < 300, `${method} ${path}: ${response.status} ${JSON.stringify(response.body)}`)
  return response.body.data as Doc
}
const clientGet = (cookie: string, path: string) => json(ctx.app, { path: `/api/v1/client${path}`, cookie })

const orgA = await createOrg('Client Commercial A', 'client-commercial-a')
const orgB = await createOrg('Client Commercial B', 'client-commercial-b')
const staffA = await staffIn('client-com-staff-a@example.com', orgA.id)
const staffB = await staffIn('client-com-staff-b@example.com', orgB.id)

const LINES = [{ description: 'Implementation sprint', quantity: '2', unitPrice: '500.00', tax: '25.00' }]

async function seedOrganization(cookie: string, name: string, currency: string) {
  const account = await staffCall(cookie, 'POST', '/accounts', {
    name,
    currency,
    billingEmail: 'billing@example.com',
    billingAddress: '1 Market Street',
  })
  const draftProposal = await staffCall(cookie, 'POST', '/proposals', {
    accountId: account.id,
    title: 'Unsent draft',
    items: LINES,
    notes: INTERNAL_NOTE,
  })
  const sentProposal = await staffCall(cookie, 'POST', '/proposals', {
    accountId: account.id,
    title: 'Sent proposal',
    items: LINES,
    notes: INTERNAL_NOTE,
  })
  await staffCall(cookie, 'POST', `/proposals/${sentProposal.id}/status`, { status: 'SENT' })
  const acceptedProposal = await staffCall(cookie, 'POST', '/proposals', { accountId: account.id, title: 'Accepted proposal', items: LINES })
  for (const status of ['SENT', 'VIEWED', 'ACCEPTED']) {
    await staffCall(cookie, 'POST', `/proposals/${acceptedProposal.id}/status`, { status })
  }
  const draftContract = await staffCall(cookie, 'POST', '/contracts', { accountId: account.id, title: 'Unshared contract' })
  const contract = await staffCall(cookie, 'POST', '/contracts', {
    accountId: account.id,
    proposalId: acceptedProposal.id,
    title: 'Services agreement',
    notes: INTERNAL_NOTE,
  })
  await staffCall(cookie, 'POST', `/contracts/${contract.id}/status`, { status: 'PENDING_SIGNATURE' })
  await staffCall(cookie, 'POST', `/contracts/${contract.id}/status`, { status: 'ACTIVE', signedAt: '2026-01-05T09:00:00.000Z' })
  const draftInvoice = await staffCall(cookie, 'POST', '/invoices', { accountId: account.id, items: LINES, dueDate: '2099-12-31' })
  const invoice = await staffCall(cookie, 'POST', '/invoices', {
    accountId: account.id,
    contractId: contract.id,
    proposalId: acceptedProposal.id,
    dueDate: '2099-12-31',
    notes: INTERNAL_NOTE,
  })
  const issued = await staffCall(cookie, 'POST', `/invoices/${invoice.id}/issue`, {})
  const succeeded = await staffCall(cookie, 'POST', '/payments', {
    invoiceId: invoice.id,
    amount: '400.00',
    method: 'BANK_TRANSFER',
    status: 'SUCCEEDED',
    provider: 'Manual',
    providerReference: PROVIDER_REFERENCE,
  })
  const pending = await staffCall(cookie, 'POST', '/payments', { invoiceId: invoice.id, amount: '100.00', method: 'CASH' })
  return { account, draftProposal, sentProposal, acceptedProposal, draftContract, contract, draftInvoice, issued, succeeded, pending }
}

const a = await seedOrganization(staffA, 'Alpha Accounts Payable', 'USD')
const b = await seedOrganization(staffB, 'Beta Accounts Payable', 'EUR')

await createClientWithMembership(ctx.pool, env, {
  email: 'com-viewer@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Commercial Viewer',
  organizationId: orgA.id,
  role: 'CLIENT_VIEWER',
})
await createClientWithMembership(ctx.pool, env, {
  email: 'com-member@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Commercial Member',
  organizationId: orgA.id,
  role: 'CLIENT_MEMBER',
})
await createClientWithMembership(ctx.pool, env, {
  email: 'com-admin@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Commercial Admin',
  organizationId: orgA.id,
  role: 'CLIENT_ADMIN',
})
await createClientWithMembership(ctx.pool, env, {
  email: 'com-member-b@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Commercial Member B',
  organizationId: orgB.id,
  role: 'CLIENT_MEMBER',
})
const multi = await createClientWithMembership(ctx.pool, env, {
  email: 'com-multi@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Commercial Multi',
  organizationId: orgA.id,
  role: 'CLIENT_MEMBER',
})
await assignClientOrganization(ctx.pool, { clientUserId: multi.id, organizationId: orgB.id, roleKey: 'CLIENT_MEMBER' })

const viewer = await loginClient('com-viewer@example.com')
const member = await loginClient('com-member@example.com')
const clientAdmin = await loginClient('com-admin@example.com')
const memberB = await loginClient('com-member-b@example.com')

const numbers = (response: { body: Body }, key = 'number') =>
  ((response.body.data as Body[]) ?? []).map((row) => row[key] as string)

test('client viewers see proposals and contracts but not invoices or payments', async () => {
  const summary = await clientGet(viewer, '/commercial/summary')
  assert.equal(summary.status, 200)
  const data = summary.body.data as Body
  assert.ok(data.proposals)
  assert.ok(data.contracts)
  assert.equal(data.invoices, null)
  assert.equal(data.payments, null)
  assert.equal((await clientGet(viewer, '/proposals')).status, 200)
  assert.equal((await clientGet(viewer, '/contracts')).status, 200)
  assert.equal((await clientGet(viewer, '/invoices')).status, 403)
  assert.equal((await clientGet(viewer, `/invoices/${a.issued.invoiceNumber}`)).status, 403)
  assert.equal((await clientGet(viewer, '/payments')).status, 403)
})

test('clients only see documents that were shared with them', async () => {
  const proposals = await clientGet(member, '/proposals')
  assert.equal(proposals.status, 200)
  assert.deepEqual(numbers(proposals).sort(), [a.sentProposal.proposalNumber, a.acceptedProposal.proposalNumber].sort())
  assert.equal((await clientGet(member, `/proposals/${a.draftProposal.proposalNumber}`)).status, 404)

  const contracts = await clientGet(member, '/contracts')
  assert.deepEqual(numbers(contracts), [a.contract.contractNumber])
  assert.equal((await clientGet(member, `/contracts/${a.draftContract.contractNumber}`)).status, 404)

  const invoices = await clientGet(member, '/invoices')
  assert.deepEqual(numbers(invoices), [a.issued.invoiceNumber])
  assert.equal((await clientGet(member, `/invoices/${a.draftInvoice.invoiceNumber}`)).status, 404)

  const payments = await clientGet(member, '/payments')
  assert.deepEqual(numbers(payments).sort(), [a.succeeded.paymentNumber, a.pending.paymentNumber].sort())
  assert.equal((await clientGet(clientAdmin, '/invoices')).status, 200)
})

test('client detail views carry backend values and line items', async () => {
  const invoice = await clientGet(member, `/invoices/${a.issued.invoiceNumber}`)
  assert.equal(invoice.status, 200)
  const view = invoice.body.data as Body & { items: Body[] }
  assert.equal(view.number, a.issued.invoiceNumber)
  assert.equal(view.status, 'PARTIALLY_PAID')
  assert.equal(view.currency, 'USD')
  assert.equal(view.total, a.issued.total)
  assert.equal(view.amountPaid, '400.00')
  assert.equal(view.amountDue, '625.00')
  assert.equal(view.contractNumber, a.contract.contractNumber)
  assert.equal(view.proposalNumber, a.acceptedProposal.proposalNumber)
  assert.equal(view.items.length, 1)
  assert.equal(view.items[0].lineTotal, '1025.00')

  const proposal = await clientGet(member, `/proposals/${a.sentProposal.proposalNumber}`)
  assert.equal(proposal.status, 200)
  assert.equal((proposal.body.data as { total: string }).total, '1025.00')

  const payment = await clientGet(member, `/payments/${a.succeeded.paymentNumber}`)
  assert.equal(payment.status, 200)
  assert.deepEqual(
    Object.keys(payment.body.data as Body).sort(),
    ['amount', 'createdAt', 'currency', 'invoiceNumber', 'method', 'number', 'paidAt', 'refundedAt', 'status'],
  )
})

test('client responses never expose ids, internal notes, provider data, or organization ids', async () => {
  const paths = [
    '/commercial/summary',
    '/proposals',
    `/proposals/${a.sentProposal.proposalNumber}`,
    '/contracts',
    `/contracts/${a.contract.contractNumber}`,
    '/invoices',
    `/invoices/${a.issued.invoiceNumber}`,
    '/payments',
    `/payments/${a.succeeded.paymentNumber}`,
  ]
  for (const path of paths) {
    const response = await clientGet(member, path)
    assert.equal(response.status, 200, path)
    const text = JSON.stringify(response.body)
    assert.equal(UUID.test(text), false, `${path} leaked a UUID`)
    assert.equal(text.includes(INTERNAL_NOTE), false, `${path} leaked internal notes`)
    assert.equal(text.includes(PROVIDER_REFERENCE), false, `${path} leaked a provider reference`)
    assert.equal(/"(id|notes|provider|providerReference|organizationId|accountId|createdBy\w*)"/.test(text), false, path)
  }
})

test('clients cannot read another organization by document number', async () => {
  assert.equal((await clientGet(member, `/proposals/${b.sentProposal.proposalNumber}`)).status, 404)
  assert.equal((await clientGet(member, `/contracts/${b.contract.contractNumber}`)).status, 404)
  assert.equal((await clientGet(member, `/invoices/${b.issued.invoiceNumber}`)).status, 404)
  assert.equal((await clientGet(member, `/payments/${b.succeeded.paymentNumber}`)).status, 404)
  assert.equal((await clientGet(memberB, `/invoices/${a.issued.invoiceNumber}`)).status, 404)
  assert.deepEqual(numbers(await clientGet(memberB, '/invoices')), [b.issued.invoiceNumber])
})

test('malformed document numbers and extra query parameters are rejected', async () => {
  assert.equal((await clientGet(member, '/proposals/not-a-number')).status, 400)
  assert.equal((await clientGet(member, `/proposals/${a.issued.invoiceNumber}`)).status, 400)
  assert.equal((await clientGet(member, `/invoices/${a.issued.id}`)).status, 400)
  assert.equal((await clientGet(member, `/commercial/summary?organizationId=${orgB.id}`)).status, 400)
  assert.equal((await clientGet(member, `/invoices?organizationId=${orgB.id}`)).status, 400)
  assert.equal((await clientGet(member, '/invoices?limit=101')).status, 400)
  const paged = await clientGet(member, '/proposals?limit=1')
  assert.equal((paged.body.data as unknown[]).length, 1)
  assert.equal((paged.body.meta as { total: number }).total, 2)
})

test('clients have no commercial mutation routes', async () => {
  const before = await ctx.pool.query<{ total: string }>('SELECT count(*)::text AS total FROM payments')
  const attempts = [
    { method: 'POST', path: '/api/v1/client/payments', body: { invoiceNumber: a.issued.invoiceNumber, amount: '625.00' } },
    { method: 'PATCH', path: `/api/v1/client/invoices/${a.issued.invoiceNumber}`, body: { amountPaid: '1025.00' } },
    { method: 'POST', path: `/api/v1/client/proposals/${a.sentProposal.proposalNumber}/status`, body: { status: 'ACCEPTED' } },
    { method: 'POST', path: `/api/v1/commercial/proposals/${a.sentProposal.id}/status`, body: { status: 'VIEWED' } },
  ]
  for (const attempt of attempts) {
    const response = await json(ctx.app, { ...attempt, cookie: member })
    assert.ok([401, 403, 404].includes(response.status), `${attempt.method} ${attempt.path} returned ${response.status}`)
  }
  const after = await ctx.pool.query<{ total: string }>('SELECT count(*)::text AS total FROM payments')
  assert.equal(after.rows[0].total, before.rows[0].total)
  const proposal = await ctx.pool.query<{ status: string }>('SELECT status FROM proposals WHERE id = $1', [a.sentProposal.id])
  assert.equal(proposal.rows[0].status, 'SENT')
})

test('staff and client session cookies are not interchangeable', async () => {
  assert.equal((await clientGet(staffA, '/invoices')).status, 401)
  assert.equal((await clientGet(staffA, '/commercial/summary')).status, 401)
  assert.equal((await json(ctx.app, { path: '/api/v1/commercial/invoices', cookie: member })).status, 401)
  assert.equal((await clientGet('', '/invoices')).status, 401)
})

test('multi-organization clients must select an organization before reading commercial data', async () => {
  const cookie = await loginClient('com-multi@example.com')
  assert.equal((await clientGet(cookie, '/commercial/summary')).status, 403)
  assert.equal((await clientGet(cookie, '/invoices')).status, 403)
  const selected = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/organization',
    body: { organizationId: orgB.id },
    cookie,
  })
  assert.equal(selected.status, 204)
  assert.deepEqual(numbers(await clientGet(cookie, '/invoices')), [b.issued.invoiceNumber])
  assert.equal((await clientGet(cookie, `/invoices/${a.issued.invoiceNumber}`)).status, 404)
})

test('a disabled organization exposes no commercial data to its clients', async () => {
  await ctx.pool.query(`UPDATE organizations SET status = 'DISABLED' WHERE id = $1`, [orgB.id])
  try {
    assert.equal((await clientGet(memberB, '/commercial/summary')).status, 403)
    assert.equal((await clientGet(memberB, '/invoices')).status, 403)
    assert.equal((await clientGet(memberB, `/invoices/${b.issued.invoiceNumber}`)).status, 403)
  } finally {
    await ctx.pool.query(`UPDATE organizations SET status = 'ACTIVE' WHERE id = $1`, [orgB.id])
  }
})

test('client summary values come from stored records', async () => {
  const summary = await clientGet(member, '/commercial/summary')
  const data = summary.body.data as {
    accounts: Array<Body>
    proposals: { byStatus: Record<string, number> }
    contracts: { byStatus: Record<string, number> }
    invoices: { byStatus: Record<string, number>; outstanding: Array<{ currency: string; amount: string; count: number }> }
    payments: { received: Array<{ currency: string; amount: string; count: number }> }
  }
  assert.deepEqual(data.accounts, [
    { name: 'Alpha Accounts Payable', currency: 'USD', billingEmail: 'billing@example.com', billingAddress: '1 Market Street' },
  ])
  assert.equal(data.proposals.byStatus.SENT, 1)
  assert.equal(data.proposals.byStatus.ACCEPTED, 1)
  assert.equal('DRAFT' in data.proposals.byStatus, false)
  assert.equal(data.contracts.byStatus.ACTIVE, 1)
  assert.equal(data.invoices.byStatus.PARTIALLY_PAID, 1)
  const stored = await ctx.pool.query<{ amount: string }>(
    `SELECT sum(amount_due)::numeric(18, 2)::text AS amount FROM invoices
     WHERE organization_id = $1 AND issued_at IS NOT NULL AND status IN ('ISSUED', 'PARTIALLY_PAID', 'OVERDUE')`,
    [orgA.id],
  )
  assert.deepEqual(data.invoices.outstanding, [{ currency: 'USD', amount: stored.rows[0].amount, count: 1 }])
  assert.deepEqual(data.payments.received, [{ currency: 'USD', amount: '400.00', count: 1 }])
})

test('portal commercial pages are excluded from indexing by robots.txt', async () => {
  const { readFile } = await import('node:fs/promises')
  const robots = await readFile(new URL('../../public/robots.txt', import.meta.url), 'utf8')
  assert.match(robots, /Disallow: \/portal/)
})
