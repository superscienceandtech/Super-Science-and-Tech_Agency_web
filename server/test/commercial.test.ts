import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { recordStaffAudit } from '../src/audit/staffAudit.ts'
import { ROLE_PERMISSIONS, permissionsForRoles, type RoleKey } from '../src/auth/roles.ts'
import { nextDocumentNumber } from '../src/commercial/numbering.ts'
import { loadConfig } from '../src/config/env.ts'
import { withTransaction } from '../src/db/transaction.ts'
import {
  TEST_SESSION_SECRET,
  TEST_STAFF_PASSWORD,
  cookieFrom,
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
type Item = { position: number; description: string; quantity: string; unitPrice: string; discount: string; tax: string; lineTotal: string }
type Doc = Body & {
  id: string
  status: string
  currency: string
  subtotal: string
  discount: string
  tax: string
  total: string
  items: Item[]
}

async function login(email: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email, password: TEST_STAFF_PASSWORD },
    cookie: '',
  })
  assert.equal(response.status, 200)
  const cookie = cookieFrom(response.headers)
  assert.ok(cookie)
  return cookie
}

async function createOrg(name: string, slug: string) {
  const response = await json(ctx.app, { method: 'POST', path: '/api/v1/organizations', body: { name, slug } })
  assert.equal(response.status, 201)
  return response.body.data as { id: string }
}

async function assignOrg(staffUserId: string, organizationId: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/staff/users/${staffUserId}/organizations`,
    body: { organizationId },
  })
  assert.equal(response.status, 204)
}

async function staff(email: string, role: RoleKey, organizations: string[]) {
  const user = await createStaffWithRole(ctx.pool, env, { email, password: TEST_STAFF_PASSWORD, displayName: email, role })
  for (const organizationId of organizations) await assignOrg(user.id, organizationId)
  return { user, cookie: await login(email) }
}

const call = (cookie: string, method: string, path: string, body?: unknown, headers?: Record<string, string>) =>
  json(ctx.app, { method, path: `/api/v1${path}`, body, cookie, headers })
const get = (cookie: string, path: string) => call(cookie, 'GET', path)
const post = (cookie: string, path: string, body?: unknown) => call(cookie, 'POST', path, body ?? {})
const patch = (cookie: string, path: string, body: unknown) => call(cookie, 'PATCH', path, body)
const data = <T = Doc>(response: { body: Body }) => response.body.data as T

const orgA = await createOrg('Commercial Org A', 'commercial-org-a')
const orgB = await createOrg('Commercial Org B', 'commercial-org-b')
const orgOff = await createOrg('Commercial Org Off', 'commercial-org-off')

const manager = await staff('com-manager-a@example.com', 'MANAGER', [orgA.id, orgOff.id])
const sales = await staff('com-sales-a@example.com', 'SALES', [orgA.id])
const viewer = await staff('com-viewer-a@example.com', 'VIEWER', [orgA.id])
const staffRole = await staff('com-staff-a@example.com', 'STAFF', [orgA.id])
const admin = await staff('com-admin-a@example.com', 'ADMIN', [orgA.id])
const managerB = await staff('com-manager-b@example.com', 'MANAGER', [orgB.id])
const multi = await staff('com-multi@example.com', 'MANAGER', [orgA.id, orgB.id])
// ctx.cookie is an ADMIN with no organization membership.
const adminNoOrg = ctx.cookie

async function company(cookie: string, name: string, organizationId?: string) {
  const response = await post(cookie, '/companies', { name, ...(organizationId ? { organizationId } : {}) })
  assert.equal(response.status, 201)
  return data<{ id: string }>(response)
}

const companyA = await company(admin.cookie, 'Alpha Robotics')
const companyB = await company(managerB.cookie, 'Beta Labs')
const companyUnassigned = await company(adminNoOrg, 'Unassigned Co')

async function account(cookie: string, body: Body) {
  const response = await post(cookie, '/commercial/accounts', body)
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return data<Body & { id: string; organizationId: string; currency: string }>(response)
}

const accountA = await account(manager.cookie, { name: 'Alpha Billing', currency: 'usd', companyId: companyA.id, organizationId: orgA.id })
const accountB = await account(managerB.cookie, { name: 'Beta Billing', currency: 'EUR' })

const LINES = [
  { description: 'Discovery workshop', quantity: '3', unitPrice: '1250.00', discount: '250.00', tax: '100.00' },
  { description: 'Hosting', quantity: '1.5', unitPrice: '0.10' },
]

async function proposal(cookie: string, accountId: string, items = LINES, title = 'Platform build') {
  const response = await post(cookie, '/commercial/proposals', { accountId, title, items })
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return data(response)
}

async function setStatus(cookie: string, kind: string, id: string, body: Body) {
  return post(cookie, `/commercial/${kind}/${id}/status`, body)
}

async function acceptedProposal(cookie: string, accountId: string, items = LINES) {
  const created = await proposal(cookie, accountId, items)
  for (const status of ['SENT', 'VIEWED', 'ACCEPTED']) {
    const response = await setStatus(cookie, 'proposals', created.id, { status })
    assert.equal(response.status, 200, JSON.stringify(response.body))
  }
  return created
}

async function issuedInvoice(cookie: string, accountId: string, items: Body[], dueDate = '2099-12-31') {
  const created = await post(cookie, '/commercial/invoices', { accountId, items, dueDate })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const issued = await post(cookie, `/commercial/invoices/${data(created).id}/issue`, {})
  assert.equal(issued.status, 200, JSON.stringify(issued.body))
  return data<Doc & { amountPaid: string; amountDue: string; invoiceNumber: string }>(issued)
}

async function auditActions(resourceId: string) {
  const result = await ctx.pool.query<{ action: string; organization_id: string | null; metadata: Body }>(
    'SELECT action, organization_id, metadata FROM security_audit_events WHERE resource_id = $1 ORDER BY occurred_at, id',
    [resourceId],
  )
  return result.rows
}

test('role matrix: VIEWER and STAFF get no commercial access; SALES is limited; MANAGER and ADMIN get all', () => {
  const commercial = (role: RoleKey) => permissionsForRoles([role]).filter((key) => key.startsWith('commercial.'))
  assert.deepEqual(commercial('VIEWER'), [])
  assert.deepEqual(commercial('STAFF'), [])
  assert.deepEqual(commercial('SALES'), [
    'commercial.accounts.create',
    'commercial.accounts.read',
    'commercial.accounts.update',
    'commercial.contracts.read',
    'commercial.proposals.create',
    'commercial.proposals.read',
    'commercial.proposals.send',
    'commercial.proposals.update',
  ])
  assert.equal(commercial('MANAGER').length, 16)
  assert.equal(commercial('ADMIN').length, 16)
  assert.equal(permissionsForRoles(['MANAGER']).includes('staff.users.manage'), false)
  for (const role of Object.keys(ROLE_PERMISSIONS) as RoleKey[]) {
    assert.equal(
      permissionsForRoles([role]).some((key) => key.includes('delete')),
      false,
      `${role} must not have a delete permission`,
    )
  }
})

test('database role grants match the code role matrix for commercial permissions', async () => {
  const result = await ctx.pool.query<{ role: string; key: string }>(
    `SELECT r.key AS role, p.key
     FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
     WHERE p.key LIKE 'commercial.%' ORDER BY r.key, p.key`,
  )
  for (const role of Object.keys(ROLE_PERMISSIONS) as RoleKey[]) {
    const fromDb = result.rows.filter((row) => row.role === role).map((row) => row.key)
    const fromCode = permissionsForRoles([role]).filter((key) => key.startsWith('commercial.'))
    assert.deepEqual(fromDb, fromCode, role)
  }
})

test('money columns are NUMERIC; no float or real column exists in commercial tables', async () => {
  const result = await ctx.pool.query<{ table_name: string; column_name: string; data_type: string }>(
    `SELECT table_name, column_name, data_type FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name IN ('commercial_accounts', 'proposals', 'proposal_items', 'contracts', 'invoices', 'invoice_items', 'payments')`,
  )
  assert.equal(result.rows.some((row) => ['real', 'double precision'].includes(row.data_type)), false)
  for (const [table, column] of [
    ['proposals', 'total'],
    ['proposal_items', 'unit_price'],
    ['invoices', 'amount_due'],
    ['invoices', 'amount_paid'],
    ['payments', 'amount'],
  ]) {
    const row = result.rows.find((candidate) => candidate.table_name === table && candidate.column_name === column)
    assert.equal(row?.data_type, 'numeric', `${table}.${column}`)
  }
})

test('account creation derives the organization, normalizes currency, and validates the company', async () => {
  assert.equal(accountA.organizationId, orgA.id)
  assert.equal(accountA.currency, 'USD')
  assert.equal(accountA.status, 'ACTIVE')
  assert.equal(accountA.companyName, 'Alpha Robotics')
  const salesAccount = await account(sales.cookie, { name: 'Sales Created', currency: 'GBP' })
  assert.equal(salesAccount.organizationId, orgA.id)

  const missingCurrency = await post(manager.cookie, '/commercial/accounts', { name: 'No Currency', organizationId: orgA.id })
  assert.equal(missingCurrency.status, 400)
  const badCurrency = await post(manager.cookie, '/commercial/accounts', { name: 'Bad', currency: 'US', organizationId: orgA.id })
  assert.equal(badCurrency.status, 400)
  const otherOrgCompany = await post(manager.cookie, '/commercial/accounts', {
    name: 'Cross',
    currency: 'USD',
    organizationId: orgA.id,
    companyId: companyB.id,
  })
  assert.equal(otherOrgCompany.status, 400)
  const unassignedCompany = await post(manager.cookie, '/commercial/accounts', {
    name: 'Unassigned link',
    currency: 'USD',
    organizationId: orgA.id,
    companyId: companyUnassigned.id,
  })
  assert.equal(unassignedCompany.status, 400)
  const duplicate = await post(manager.cookie, '/commercial/accounts', { name: 'alpha billing', currency: 'USD', organizationId: orgA.id })
  assert.equal(duplicate.status, 409)
  const multiNeedsOrg = await post(multi.cookie, '/commercial/accounts', { name: 'Ambiguous', currency: 'USD' })
  assert.equal(multiNeedsOrg.status, 400)

  const audit = await auditActions(accountA.id)
  assert.equal(audit[0]?.action, 'COMMERCIAL_ACCOUNT_CREATED')
  assert.equal(audit[0]?.organization_id, orgA.id)
})

test('organization ids from the browser never widen scope', async () => {
  const spoofCreate = await post(manager.cookie, '/commercial/accounts', { name: 'Spoof', currency: 'USD', organizationId: orgB.id })
  assert.equal(spoofCreate.status, 400)
  const spoofList = await get(manager.cookie, `/commercial/accounts?organizationId=${orgB.id}`)
  assert.equal(spoofList.status, 200)
  assert.equal((spoofList.body.meta as { total: number }).total, 0)
  const adminNoOrgCreate = await post(adminNoOrg, '/commercial/accounts', { name: 'Nowhere', currency: 'USD' })
  assert.equal(adminNoOrgCreate.status, 400)
  const adminNoOrgList = await get(adminNoOrg, '/commercial/accounts')
  assert.equal(adminNoOrgList.status, 200)
  assert.equal((adminNoOrgList.body.meta as { total: number }).total, 0)
  const adminNoOrgGet = await get(adminNoOrg, `/commercial/accounts/${accountA.id}`)
  assert.equal(adminNoOrgGet.status, 404)
})

test('cross-organization reads and mutations are 404, never 200', async () => {
  assert.equal((await get(managerB.cookie, `/commercial/accounts/${accountA.id}`)).status, 404)
  assert.equal((await patch(managerB.cookie, `/commercial/accounts/${accountA.id}`, { name: 'Hijack' })).status, 404)
  const listB = await get(managerB.cookie, '/commercial/accounts')
  assert.deepEqual(
    (listB.body.data as Array<{ id: string }>).map((row) => row.id),
    [accountB.id],
  )
  const proposalA = await proposal(manager.cookie, accountA.id)
  assert.equal((await get(managerB.cookie, `/commercial/proposals/${proposalA.id}`)).status, 404)
  assert.equal((await setStatus(managerB.cookie, 'proposals', proposalA.id, { status: 'SENT' })).status, 404)
  assert.equal((await patch(managerB.cookie, `/commercial/proposals/${proposalA.id}`, { notes: 'x' })).status, 404)
  const crossAccount = await post(managerB.cookie, '/commercial/proposals', { accountId: accountA.id, title: 'Cross', items: [] })
  assert.equal(crossAccount.status, 400)
})

test('roles without the permission get 403 on reads and mutations', async () => {
  for (const cookie of [viewer.cookie, staffRole.cookie]) {
    assert.equal((await get(cookie, '/commercial/accounts')).status, 403)
    assert.equal((await get(cookie, '/commercial/summary')).status, 403)
    assert.equal((await post(cookie, '/commercial/accounts', { name: 'Nope', currency: 'USD' })).status, 403)
    assert.equal((await patch(cookie, `/commercial/accounts/${accountA.id}`, { name: 'Nope' })).status, 403)
  }
  assert.equal((await get(sales.cookie, '/commercial/invoices')).status, 403)
  assert.equal((await get(sales.cookie, '/commercial/payments')).status, 403)
  assert.equal((await post(sales.cookie, '/commercial/contracts', { accountId: accountA.id, title: 'x' })).status, 403)
  assert.equal((await get(sales.cookie, '/commercial/contracts')).status, 200)
  const unauthenticated = await json(ctx.app, { path: '/api/v1/commercial/accounts', cookie: '' })
  assert.equal(unauthenticated.status, 401)
})

test('proposal totals are computed on the server with exact decimal math', async () => {
  const created = await proposal(manager.cookie, accountA.id)
  assert.match(String(created.proposalNumber), /^PROP-\d{6}$/)
  assert.equal(created.status, 'DRAFT')
  assert.equal(created.currency, 'USD')
  assert.deepEqual(
    created.items.map((item) => [item.position, item.quantity, item.unitPrice, item.discount, item.tax, item.lineTotal]),
    [
      [1, '3.0000', '1250.00', '250.00', '100.00', '3600.00'],
      [2, '1.5000', '0.10', '0.00', '0.00', '0.15'],
    ],
  )
  assert.deepEqual([created.subtotal, created.discount, created.tax, created.total], ['3750.15', '250.00', '100.00', '3600.15'])

  const floaty = await proposal(manager.cookie, accountA.id, [
    { description: 'A', quantity: '1', unitPrice: '0.10' },
    { description: 'B', quantity: '1', unitPrice: '0.20' },
    { description: 'Half up', quantity: '0.125', unitPrice: '0.20' },
  ])
  assert.equal(floaty.items[2].lineTotal, '0.03')
  assert.equal(floaty.total, '0.33')

  const browserTotal = await post(manager.cookie, '/commercial/proposals', {
    accountId: accountA.id,
    title: 'Trust me',
    items: LINES,
    total: '1.00',
  })
  assert.equal(browserTotal.status, 400)
  const lineTotal = await post(manager.cookie, '/commercial/proposals', {
    accountId: accountA.id,
    title: 'Trust me',
    items: [{ ...LINES[1], lineTotal: '999.00' }],
  })
  assert.equal(lineTotal.status, 400)
})

test('line item validation rejects zero quantity, negatives, JSON numbers, and oversized discounts', async () => {
  const cases: Body[] = [
    { description: 'Zero', quantity: '0', unitPrice: '1.00' },
    { description: 'Negative', quantity: '1', unitPrice: '-1.00' },
    { description: 'Number', quantity: '1', unitPrice: 12.5 },
    { description: 'Three decimals', quantity: '1', unitPrice: '1.005' },
    { description: 'Discount', quantity: '1', unitPrice: '10.00', discount: '10.01' },
    { description: 'Negative tax', quantity: '1', unitPrice: '10.00', tax: '-1' },
    { description: '', quantity: '1', unitPrice: '10.00' },
  ]
  for (const item of cases) {
    const response = await post(manager.cookie, '/commercial/proposals', { accountId: accountA.id, title: 'Invalid', items: [item] })
    assert.equal(response.status, 400, JSON.stringify(item))
  }
})

test('proposal transitions follow the backend state machine', async () => {
  const empty = await proposal(sales.cookie, accountA.id, [])
  assert.equal((await setStatus(sales.cookie, 'proposals', empty.id, { status: 'SENT' })).status, 409)

  const created = await proposal(sales.cookie, accountA.id)
  assert.equal((await setStatus(sales.cookie, 'proposals', created.id, { status: 'ACCEPTED' })).status, 409)
  assert.equal((await setStatus(sales.cookie, 'proposals', created.id, { status: 'DRAFT' })).status, 400)
  assert.equal((await setStatus(viewer.cookie, 'proposals', created.id, { status: 'SENT' })).status, 403)
  const sent = await setStatus(sales.cookie, 'proposals', created.id, { status: 'SENT' })
  assert.equal(sent.status, 200)
  assert.ok(data(sent).sentAt)
  assert.equal((await patch(sales.cookie, `/commercial/proposals/${created.id}`, { title: 'Changed' })).status, 409)
  assert.equal((await patch(sales.cookie, `/commercial/proposals/${created.id}`, { items: [] })).status, 409)
  const notes = await patch(sales.cookie, `/commercial/proposals/${created.id}`, { notes: 'Internal follow-up' })
  assert.equal(notes.status, 200)
  assert.equal(data(notes).notes, 'Internal follow-up')
  assert.equal((await setStatus(sales.cookie, 'proposals', created.id, { status: 'VIEWED' })).status, 200)
  const accepted = await setStatus(sales.cookie, 'proposals', created.id, { status: 'ACCEPTED' })
  assert.equal(accepted.status, 200)
  assert.ok(data(accepted).acceptedAt)
  assert.equal((await setStatus(sales.cookie, 'proposals', created.id, { status: 'CANCELLED' })).status, 409)
  assert.equal((await setStatus(sales.cookie, 'proposals', created.id, { status: 'REJECTED' })).status, 409)

  const actions = (await auditActions(created.id)).map((row) => row.action)
  assert.deepEqual(actions, ['PROPOSAL_CREATED', 'PROPOSAL_SENT', 'PROPOSAL_UPDATED', 'PROPOSAL_UPDATED', 'PROPOSAL_ACCEPTED'])

  const rejected = await proposal(sales.cookie, accountA.id)
  await setStatus(sales.cookie, 'proposals', rejected.id, { status: 'SENT' })
  await setStatus(sales.cookie, 'proposals', rejected.id, { status: 'VIEWED' })
  const rejectedResponse = await setStatus(sales.cookie, 'proposals', rejected.id, { status: 'REJECTED' })
  assert.equal(rejectedResponse.status, 200)
  assert.equal((await auditActions(rejected.id)).at(-1)?.action, 'PROPOSAL_REJECTED')
})

test('draft proposals can be repriced and a past valid-until date blocks sending', async () => {
  const created = await proposal(manager.cookie, accountA.id)
  const repriced = await patch(manager.cookie, `/commercial/proposals/${created.id}`, {
    items: [{ description: 'Single', quantity: '2', unitPrice: '99.99', tax: '0.02' }],
    validUntil: '2000-01-01',
  })
  assert.equal(repriced.status, 200)
  assert.equal(data(repriced).total, '200.00')
  assert.equal(data(repriced).items.length, 1)
  assert.equal((await setStatus(manager.cookie, 'proposals', created.id, { status: 'SENT' })).status, 409)
})

test('account currency is locked once priced documents exist and inactive accounts take no new documents', async () => {
  const fresh = await account(manager.cookie, { name: 'Currency Lock', currency: 'USD', organizationId: orgA.id })
  const changed = await patch(manager.cookie, `/commercial/accounts/${fresh.id}`, { currency: 'cad' })
  assert.equal(changed.status, 200)
  assert.equal(data(changed).currency, 'CAD')
  await proposal(manager.cookie, fresh.id)
  assert.equal((await patch(manager.cookie, `/commercial/accounts/${fresh.id}`, { currency: 'USD' })).status, 409)
  const inactive = await patch(manager.cookie, `/commercial/accounts/${fresh.id}`, { status: 'INACTIVE' })
  assert.equal(inactive.status, 200)
  const blocked = await post(manager.cookie, '/commercial/proposals', { accountId: fresh.id, title: 'Late', items: LINES })
  assert.equal(blocked.status, 409)
  const audit = await auditActions(fresh.id)
  assert.equal(audit.at(-1)?.action, 'COMMERCIAL_ACCOUNT_UPDATED')
  assert.equal(audit.at(-1)?.metadata.toStatus, 'INACTIVE')
})

test('contracts link only accepted proposals and follow the contract state machine', async () => {
  const draftProposal = await proposal(manager.cookie, accountA.id)
  const notAccepted = await post(manager.cookie, '/commercial/contracts', { accountId: accountA.id, proposalId: draftProposal.id, title: 'x' })
  assert.equal(notAccepted.status, 409)
  const accepted = await acceptedProposal(manager.cookie, accountA.id)
  const wrongAccount = await post(managerB.cookie, '/commercial/contracts', { accountId: accountB.id, proposalId: accepted.id, title: 'x' })
  assert.equal(wrongAccount.status, 400)
  const badDates = await post(manager.cookie, '/commercial/contracts', {
    accountId: accountA.id,
    title: 'Dates',
    startDate: '2026-05-01',
    endDate: '2026-04-01',
  })
  assert.equal(badDates.status, 400)

  const created = await post(manager.cookie, '/commercial/contracts', {
    accountId: accountA.id,
    proposalId: accepted.id,
    title: 'Master services agreement',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    notes: 'Internal only',
  })
  assert.equal(created.status, 201)
  const contract = data(created)
  assert.match(String(contract.contractNumber), /^CON-\d{6}$/)
  assert.equal(contract.proposalNumber, accepted.proposalNumber)
  assert.equal((await patch(manager.cookie, `/commercial/contracts/${contract.id}`, { endDate: '2025-01-01' })).status, 400)

  assert.equal((await setStatus(manager.cookie, 'contracts', contract.id, { status: 'ACTIVE' })).status, 409)
  const pending = await setStatus(manager.cookie, 'contracts', contract.id, { status: 'PENDING_SIGNATURE' })
  assert.equal(pending.status, 200)
  assert.ok(data(pending).sharedAt)
  assert.equal((await patch(manager.cookie, `/commercial/contracts/${contract.id}`, { title: 'Too late' })).status, 409)
  const future = new Date(Date.now() + 86_400_000).toISOString()
  assert.equal((await setStatus(manager.cookie, 'contracts', contract.id, { status: 'ACTIVE', signedAt: future })).status, 400)
  const signedAt = '2026-01-02T10:00:00.000Z'
  const active = await setStatus(manager.cookie, 'contracts', contract.id, { status: 'ACTIVE', signedAt })
  assert.equal(active.status, 200)
  assert.equal(data(active).signedAt, signedAt)
  assert.equal((await setStatus(manager.cookie, 'contracts', contract.id, { status: 'TERMINATED' })).status, 200)
  assert.equal((await setStatus(manager.cookie, 'contracts', contract.id, { status: 'ACTIVE' })).status, 409)
  const actions = (await auditActions(contract.id)).map((row) => row.action)
  assert.deepEqual(actions, ['CONTRACT_CREATED', 'CONTRACT_UPDATED', 'CONTRACT_ACTIVATED', 'CONTRACT_UPDATED'])
})

test('invoices copy accepted proposal items, validate dates, and issue once', async () => {
  const accepted = await acceptedProposal(manager.cookie, accountA.id)
  const fromProposal = await post(manager.cookie, '/commercial/invoices', { accountId: accountA.id, proposalId: accepted.id })
  assert.equal(fromProposal.status, 201)
  const invoice = data<Doc & { invoiceNumber: string; amountDue: string; amountPaid: string; proposalNumber: string }>(fromProposal)
  assert.match(invoice.invoiceNumber, /^INV-\d{6}$/)
  assert.equal(invoice.total, accepted.total)
  assert.equal(invoice.items.length, accepted.items.length)
  assert.equal(invoice.proposalNumber, accepted.proposalNumber)
  assert.equal(invoice.status, 'DRAFT')

  assert.equal((await post(manager.cookie, `/commercial/invoices/${invoice.id}/issue`, {})).status, 409)
  const badDates = await patch(manager.cookie, `/commercial/invoices/${invoice.id}`, { issueDate: '2026-03-10', dueDate: '2026-03-01' })
  assert.equal(badDates.status, 400)
  assert.equal((await patch(manager.cookie, `/commercial/invoices/${invoice.id}`, { dueDate: '2099-01-31' })).status, 200)
  const issued = await post(manager.cookie, `/commercial/invoices/${invoice.id}/issue`, { issueDate: '2026-03-01' })
  assert.equal(issued.status, 200)
  assert.equal(data(issued).status, 'ISSUED')
  assert.equal(data(issued).issueDate, '2026-03-01')
  assert.equal(data(issued).amountDue, accepted.total)
  assert.equal(data(issued).amountPaid, '0.00')
  assert.equal((await post(manager.cookie, `/commercial/invoices/${invoice.id}/issue`, {})).status, 409)
  assert.equal((await patch(manager.cookie, `/commercial/invoices/${invoice.id}`, { items: [] })).status, 409)
  assert.equal((await patch(manager.cookie, `/commercial/invoices/${invoice.id}`, { notes: 'Chased by email' })).status, 200)
  assert.equal(
    (await post(manager.cookie, `/commercial/invoices/${invoice.id}/status`, { status: 'OVERDUE' })).status,
    409,
    'not yet past the due date',
  )
  assert.equal((await post(manager.cookie, `/commercial/invoices/${invoice.id}/status`, { status: 'CANCELLED' })).status, 409)
  assert.equal((await post(manager.cookie, `/commercial/invoices/${invoice.id}/status`, { status: 'PAID' })).status, 400)
  const actions = (await auditActions(invoice.id)).map((row) => row.action)
  assert.deepEqual(actions.slice(0, 3), ['INVOICE_CREATED', 'INVOICE_UPDATED', 'INVOICE_ISSUED'])
})

test('draft invoices can be voided or cancelled; contracts must be signed to invoice', async () => {
  const voidable = await post(manager.cookie, '/commercial/invoices', { accountId: accountA.id, items: LINES })
  const voided = await post(manager.cookie, `/commercial/invoices/${data(voidable).id}/status`, { status: 'VOID' })
  assert.equal(voided.status, 200)
  assert.equal(data(voided).status, 'VOID')
  assert.equal((await auditActions(data(voidable).id)).at(-1)?.action, 'INVOICE_VOIDED')
  const cancellable = await post(manager.cookie, '/commercial/invoices', { accountId: accountA.id, items: LINES })
  assert.equal((await post(manager.cookie, `/commercial/invoices/${data(cancellable).id}/status`, { status: 'CANCELLED' })).status, 200)

  const draftContract = await post(manager.cookie, '/commercial/contracts', { accountId: accountA.id, title: 'Unsigned' })
  const unsigned = await post(manager.cookie, '/commercial/invoices', { accountId: accountA.id, contractId: data(draftContract).id, items: LINES })
  assert.equal(unsigned.status, 409)
  const pastDue = await post(manager.cookie, '/commercial/invoices', {
    accountId: accountA.id,
    items: LINES,
    issueDate: '2020-01-01',
    dueDate: '2020-01-31',
  })
  assert.equal((await post(manager.cookie, `/commercial/invoices/${data(pastDue).id}/issue`, {})).status, 200)
  const overdue = await post(manager.cookie, `/commercial/invoices/${data(pastDue).id}/status`, { status: 'OVERDUE' })
  assert.equal(overdue.status, 200)
  assert.equal(data(overdue).status, 'OVERDUE')
})

test('payments derive the invoice balance and status from succeeded payments only', async () => {
  const invoice = await issuedInvoice(manager.cookie, accountA.id, [{ description: 'Build', quantity: '1', unitPrice: '100.00' }])
  const pay = (body: Body) => post(manager.cookie, '/commercial/payments', { invoiceId: invoice.id, method: 'BANK_TRANSFER', ...body })

  assert.equal((await pay({ amount: '100.01', status: 'SUCCEEDED' })).status, 409)
  assert.equal((await pay({ amount: '0', status: 'SUCCEEDED' })).status, 400)
  assert.equal((await pay({ amount: '10.00', currency: 'EUR' })).status, 400)
  assert.equal((await pay({ amount: 10 })).status, 400)
  assert.equal((await pay({ amount: '10.00', providerReference: '4111 1111 1111 1111' })).status, 400)
  assert.equal((await pay({ amount: '10.00', method: 'CRYPTO' })).status, 400)
  assert.equal((await pay({ amount: '10.00', status: 'PENDING', paidAt: new Date().toISOString() })).status, 400)

  const partial = await pay({ amount: '40.00', status: 'SUCCEEDED', provider: 'Manual', providerReference: 'BANK-REF-77' })
  assert.equal(partial.status, 201)
  assert.match(String(data(partial).paymentNumber), /^PAY-\d{6}$/)
  assert.equal(data(partial).currency, 'USD')
  let current = data<Body>(await get(manager.cookie, `/commercial/invoices/${invoice.id}`))
  assert.deepEqual([current.status, current.amountPaid, current.amountDue], ['PARTIALLY_PAID', '40.00', '60.00'])

  const pending = await pay({ amount: '50.00' })
  assert.equal(pending.status, 201)
  assert.equal(data(pending).status, 'PENDING')
  current = data<Body>(await get(manager.cookie, `/commercial/invoices/${invoice.id}`))
  assert.equal(current.amountPaid, '40.00', 'pending payments do not change the balance')

  const tooMuch = await pay({ amount: '60.00', status: 'SUCCEEDED' })
  assert.equal(tooMuch.status, 201)
  const overSettle = await setStatus(manager.cookie, 'payments', data(pending).id, { status: 'SUCCEEDED' })
  assert.equal(overSettle.status, 409, 'settling the pending payment would exceed the balance')
  current = data<Body>(await get(manager.cookie, `/commercial/invoices/${invoice.id}`))
  assert.deepEqual([current.status, current.amountPaid, current.amountDue], ['PAID', '100.00', '0.00'])
  assert.equal((await pay({ amount: '1.00' })).status, 409)
  assert.equal((await setStatus(manager.cookie, 'payments', data(pending).id, { status: 'CANCELLED' })).status, 200)

  const refunded = await setStatus(manager.cookie, 'payments', data(tooMuch).id, { status: 'REFUNDED' })
  assert.equal(refunded.status, 200)
  assert.ok(data(refunded).refundedAt)
  current = data<Body>(await get(manager.cookie, `/commercial/invoices/${invoice.id}`))
  assert.deepEqual([current.status, current.amountPaid, current.amountDue], ['PARTIALLY_PAID', '40.00', '60.00'])
  assert.equal((await setStatus(manager.cookie, 'payments', data(tooMuch).id, { status: 'SUCCEEDED' })).status, 409)
  assert.equal((await post(manager.cookie, `/commercial/invoices/${invoice.id}/status`, { status: 'VOID' })).status, 409)

  const list = await get(manager.cookie, `/commercial/payments?invoiceId=${invoice.id}`)
  assert.equal((list.body.meta as { total: number }).total, 3)
  const partialAudit = (await auditActions(data(partial).id)).map((row) => row.action)
  assert.deepEqual(partialAudit, ['PAYMENT_CREATED', 'PAYMENT_SUCCEEDED'])
  assert.equal((await auditActions(data(tooMuch).id)).at(-1)?.action, 'PAYMENT_REFUNDED')
  const invoiceAudit = (await auditActions(invoice.id)).map((row) => row.metadata.toStatus)
  assert.ok(invoiceAudit.includes('PAID'))
})

test('decimal payments settle an invoice exactly (0.10 + 0.20 = 0.30)', async () => {
  const invoice = await issuedInvoice(manager.cookie, accountA.id, [{ description: 'Tiny', quantity: '1', unitPrice: '0.30' }])
  for (const amount of ['0.10', '0.20']) {
    const response = await post(manager.cookie, '/commercial/payments', { invoiceId: invoice.id, amount, method: 'CASH', status: 'SUCCEEDED' })
    assert.equal(response.status, 201)
  }
  const settled = data<Body>(await get(manager.cookie, `/commercial/invoices/${invoice.id}`))
  assert.deepEqual([settled.status, settled.amountPaid, settled.amountDue], ['PAID', '0.30', '0.00'])
})

test('payments cannot be recorded on draft invoices or by roles without payment permission', async () => {
  const draft = await post(manager.cookie, '/commercial/invoices', { accountId: accountA.id, items: LINES })
  const onDraft = await post(manager.cookie, '/commercial/payments', { invoiceId: data(draft).id, amount: '1.00', method: 'CASH' })
  assert.equal(onDraft.status, 409)
  const invoice = await issuedInvoice(manager.cookie, accountA.id, LINES)
  const bySales = await post(sales.cookie, '/commercial/payments', { invoiceId: invoice.id, amount: '1.00', method: 'CASH' })
  assert.equal(bySales.status, 403)
  const crossOrg = await post(managerB.cookie, '/commercial/payments', { invoiceId: invoice.id, amount: '1.00', method: 'CASH' })
  assert.equal(crossOrg.status, 400)
})

test('concurrent payments cannot overpay an invoice', async () => {
  const invoice = await issuedInvoice(manager.cookie, accountA.id, [{ description: 'Race', quantity: '1', unitPrice: '100.00' }])
  const responses = await Promise.all(
    Array.from({ length: 5 }, () =>
      post(manager.cookie, '/commercial/payments', { invoiceId: invoice.id, amount: '40.00', method: 'CARD', status: 'SUCCEEDED' }),
    ),
  )
  const statuses = responses.map((response) => response.status).sort()
  assert.deepEqual(statuses, [201, 201, 409, 409, 409])
  const settled = data<Body>(await get(manager.cookie, `/commercial/invoices/${invoice.id}`))
  assert.deepEqual([settled.amountPaid, settled.amountDue, settled.status], ['80.00', '20.00', 'PARTIALLY_PAID'])
})

test('concurrent creation yields unique, gapless document numbers', async () => {
  const before = await ctx.pool.query<{ next_value: string }>(`SELECT next_value::text FROM commercial_number_sequences WHERE kind = 'PROPOSAL'`)
  const responses = await Promise.all(
    Array.from({ length: 8 }, (_, index) =>
      post(manager.cookie, '/commercial/proposals', { accountId: accountA.id, title: `Race ${index}`, items: [] }),
    ),
  )
  assert.ok(responses.every((response) => response.status === 201))
  const numbers = responses.map((response) => Number(String(data(response).proposalNumber).slice(5))).sort((a, b) => a - b)
  assert.equal(new Set(numbers).size, 8)
  const start = Number(before.rows[0].next_value)
  assert.deepEqual(numbers, Array.from({ length: 8 }, (_, index) => start + index))
})

test('a rolled-back transaction releases its document number and audit row', async () => {
  const sequence = () =>
    ctx.pool.query<{ next_value: string }>(`SELECT next_value::text FROM commercial_number_sequences WHERE kind = 'INVOICE'`)
  const auditCount = () =>
    ctx.pool.query<{ total: string }>(`SELECT count(*)::text AS total FROM security_audit_events WHERE action = 'INVOICE_CREATED'`)
  const before = await sequence()
  const auditBefore = await auditCount()
  await assert.rejects(
    withTransaction(ctx.pool, async (client) => {
      assert.match(await nextDocumentNumber(client, 'INVOICE'), /^INV-\d{6}$/)
      await recordStaffAudit(client, { staffUserId: manager.user.id }, {
        action: 'INVOICE_CREATED',
        resourceType: 'invoice',
        resourceId: 'rolled-back',
        organizationId: orgA.id,
      })
      throw new Error('simulated failure after numbering')
    }),
    /simulated failure/,
  )
  assert.equal((await sequence()).rows[0].next_value, before.rows[0].next_value)
  assert.equal((await auditCount()).rows[0].total, auditBefore.rows[0].total)

  const draftContract = await post(manager.cookie, '/commercial/contracts', { accountId: accountA.id, title: 'Unsigned again' })
  const failed = await post(manager.cookie, '/commercial/invoices', { accountId: accountA.id, contractId: data(draftContract).id, items: LINES })
  assert.equal(failed.status, 409)
  assert.equal((await sequence()).rows[0].next_value, before.rows[0].next_value)
})

test('lists are paged and filtered on the server with bounded, parameterized search', async () => {
  const page = await get(manager.cookie, '/commercial/proposals?limit=2')
  assert.equal(page.status, 200)
  assert.equal((page.body.data as unknown[]).length, 2)
  assert.ok((page.body.meta as { total: number }).total > 2)
  const byStatus = await get(manager.cookie, '/commercial/proposals?status=ACCEPTED&limit=100')
  assert.ok((byStatus.body.data as Array<{ status: string }>).every((row) => row.status === 'ACCEPTED'))
  const numbered = (page.body.data as Array<{ proposalNumber: string }>)[0].proposalNumber
  const search = await get(manager.cookie, `/commercial/proposals?q=${encodeURIComponent(numbered)}`)
  assert.equal((search.body.data as Array<{ proposalNumber: string }>)[0]?.proposalNumber, numbered)
  const injection = await get(manager.cookie, `/commercial/invoices?q=${encodeURIComponent("' OR 1=1 --")}`)
  assert.equal(injection.status, 200)
  assert.equal((injection.body.meta as { total: number }).total, 0)
  assert.equal((await get(manager.cookie, '/commercial/proposals?limit=101')).status, 400)
  assert.equal((await get(manager.cookie, '/commercial/proposals?sort=total')).status, 400)
  assert.equal((await get(manager.cookie, `/commercial/proposals?q=${'x'.repeat(101)}`)).status, 400)
  assert.equal((await get(manager.cookie, '/commercial/accounts/not-a-uuid')).status, 400)
  const byAccount = await get(manager.cookie, `/commercial/invoices?accountId=${accountA.id}&limit=100`)
  assert.ok((byAccount.body.data as Array<{ accountId: string }>).every((row) => row.accountId === accountA.id))
})

test('summary returns per-currency totals for readable sections only', async () => {
  const summary = await get(manager.cookie, `/commercial/summary?organizationId=${orgA.id}`)
  assert.equal(summary.status, 200)
  const body = data<{
    accounts: { total: number }
    invoices: { outstanding: Array<{ currency: string; amount: string }> }
    payments: { received: Array<{ currency: string; amount: string }> }
  }>(summary)
  assert.ok(body.accounts.total >= 1)
  const outstanding = await ctx.pool.query<{ amount: string }>(
    `SELECT sum(amount_due)::numeric(18, 2)::text AS amount FROM invoices
     WHERE organization_id = $1 AND currency = 'USD' AND status IN ('ISSUED', 'PARTIALLY_PAID', 'OVERDUE')`,
    [orgA.id],
  )
  assert.equal(body.invoices.outstanding.find((row) => row.currency === 'USD')?.amount, outstanding.rows[0].amount)
  assert.ok(body.payments.received.length >= 1)
  const salesSummary = data<{ invoices: unknown; payments: unknown; proposals: unknown }>(await get(sales.cookie, '/commercial/summary'))
  assert.equal(salesSummary.invoices, null)
  assert.equal(salesSummary.payments, null)
  assert.ok(salesSummary.proposals)
  const otherOrg = data<{ accounts: { total: number } }>(await get(manager.cookie, `/commercial/summary?organizationId=${orgB.id}`))
  assert.equal(otherOrg.accounts.total, 0)
})

test('a disabled organization exposes no commercial records', async () => {
  const offAccount = await account(manager.cookie, { name: 'Off Billing', currency: 'USD', organizationId: orgOff.id })
  assert.equal((await get(manager.cookie, `/commercial/accounts/${offAccount.id}`)).status, 200)
  await ctx.pool.query(`UPDATE organizations SET status = 'DISABLED' WHERE id = $1`, [orgOff.id])
  try {
    assert.equal((await get(manager.cookie, `/commercial/accounts/${offAccount.id}`)).status, 404)
    const list = await get(manager.cookie, '/commercial/accounts?limit=100')
    assert.equal((list.body.data as Array<{ id: string }>).some((row) => row.id === offAccount.id), false)
    assert.equal((await patch(manager.cookie, `/commercial/accounts/${offAccount.id}`, { name: 'Revived' })).status, 404)
  } finally {
    await ctx.pool.query(`UPDATE organizations SET status = 'ACTIVE' WHERE id = $1`, [orgOff.id])
  }
})

test('mutations from a disallowed origin are rejected', async () => {
  const response = await call(manager.cookie, 'POST', '/commercial/accounts', { name: 'Origin', currency: 'USD' }, {
    Origin: 'https://evil.example',
  })
  assert.equal(response.status, 403)
  assert.equal((response.body.error as { code: string }).code, 'ORIGIN_NOT_ALLOWED')
})

test('database constraints reject inconsistent money and historical deletes', async () => {
  const invoice = await issuedInvoice(manager.cookie, accountA.id, LINES)
  await assert.rejects(
    () => ctx.pool.query('UPDATE invoices SET total = total + 1 WHERE id = $1', [invoice.id]),
    /invoices_total_check|invoices_amount_due_check|check/i,
  )
  await assert.rejects(
    () => ctx.pool.query('UPDATE invoices SET amount_paid = total + 1, amount_due = -1 WHERE id = $1', [invoice.id]),
    /check/i,
  )
  await assert.rejects(() => ctx.pool.query('DELETE FROM commercial_accounts WHERE id = $1', [accountA.id]), /foreign key|violates/i)
  await assert.rejects(() => ctx.pool.query('DELETE FROM invoices WHERE id = $1', [invoice.id]), /foreign key|violates/i)
  await assert.rejects(
    () => ctx.pool.query(`UPDATE commercial_accounts SET currency = 'JPY' WHERE id = $1`, [accountA.id]),
    /foreign key|violates/i,
  )
  await assert.rejects(
    () =>
      ctx.pool.query(
        `INSERT INTO proposal_items (proposal_id, position, description, quantity, unit_price, discount, tax, line_total)
         SELECT id, 99, 'Bad', 1, 10, 0, 0, 11 FROM proposals LIMIT 1`,
      ),
    /proposal_items_line_total_check/,
  )
})

test('staff responses never include card data or secrets', async () => {
  const payments = await get(manager.cookie, '/commercial/payments?limit=100')
  const text = JSON.stringify(payments.body)
  assert.equal(/cvv|card_number|cardNumber|password|secret/i.test(text), false)
  const columns = await ctx.pool.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns WHERE table_name = 'payments'`,
  )
  assert.equal(columns.rows.some((row) => /card|cvv|pan|secret|password/i.test(row.column_name)), false)
})
