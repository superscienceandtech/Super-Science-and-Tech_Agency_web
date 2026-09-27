import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { csvCell, csvText, toCsv, type ReportColumn } from '../src/analytics/csv.ts'
import { bucketStarts, resolveRange } from '../src/analytics/dateRange.ts'
import { bounded, MAX_REPORT_ROWS } from '../src/analytics/reports.ts'
import { rate } from '../src/analytics/sql.ts'
import { setStaffUserStatus } from '../src/auth/staffUserRepository.ts'
import { ROLE_PERMISSIONS, type RoleKey } from '../src/auth/roles.ts'
import { setClientUserStatus } from '../src/client/clientUserRepository.ts'
import { binary, createTestApp } from './helpers.ts'
import { supportHarness, UUID, type Actor, type Body } from './supportFixtures.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

const { api, createOrg, staff, client } = supportHarness(ctx)
const q = <T extends Body = Body>(sql: string, params: unknown[] = []) => ctx.pool.query<T>(sql, params)
const insertId = async (sql: string, params: unknown[]) => (await q<{ id: string }>(sql, params)).rows[0].id

/** Fixed March 2025 period, well in the past, so period figures never depend on today's date. */
const MARCH = 'preset=CUSTOM&from=2025-03-01&to=2025-03-31'
const SECRET_EMAIL = 'lead-secret@example.test'
const SECRET_NOTE = 'PRIVATE-QUALIFICATION-NOTE'
const SECRET_PROVIDER_REF = 'pi_secret_provider_reference'

const alpha = await createOrg('Alpha Analytics', 'alpha-analytics')
const beta = await createOrg('Beta Analytics', 'beta-analytics')
const delta = await createOrg('Delta Disabled', 'delta-disabled')

const managerA = await staff('an-manager-a@example.com', 'MANAGER', [alpha.id])
const salesA = await staff('an-sales-a@example.com', 'SALES', [alpha.id])
const agentA = await staff('an-agent-a@example.com', 'STAFF', [alpha.id])
const viewerA = await staff('an-viewer-a@example.com', 'VIEWER', [alpha.id])
const managerB = await staff('an-manager-b@example.com', 'MANAGER', [beta.id])
const managerAB = await staff('an-manager-ab@example.com', 'MANAGER', [alpha.id, beta.id])
const disabledManagerA = await staff('an-disabled-a@example.com', 'MANAGER', [alpha.id])
const managerD = await staff('an-manager-d@example.com', 'MANAGER', [delta.id])
/** ADMIN role with zero organization memberships (created by createTestApp). */
const adminNoMemberships: Actor = { id: '', cookie: ctx.cookie }

const clientAlpha = await client('an-client-a@example.com', 'Ada Alpha', alpha.id, 'CLIENT_ADMIN')
const clientAlphaViewer = await client('an-client-a-viewer@example.com', 'Val Alpha', alpha.id, 'CLIENT_VIEWER')
const clientBeta = await client('an-client-b@example.com', 'Ben Beta', beta.id, 'CLIENT_ADMIN')
const clientDisabled = await client('an-client-disabled@example.com', 'Dee Alpha', alpha.id, 'CLIENT_MEMBER')
const clientDelta = await client('an-client-d@example.com', 'Dan Delta', delta.id, 'CLIENT_ADMIN')

// ---------------------------------------------------------------------------------------------
// Fixtures. Every timestamp is explicit so every expected value below can be derived by hand.
// ---------------------------------------------------------------------------------------------

async function lead(org: string | null, status: string, source: string, createdAt: string) {
  return insertId(
    `INSERT INTO leads (organization_id, status, source, name, email, summary, qualification_notes, created_at, updated_at)
     VALUES ($1, $2, $3, 'Fixture lead', $4, 'Fixture summary', $5, $6, $6) RETURNING id`,
    [org, status, source, SECRET_EMAIL, SECRET_NOTE, createdAt],
  )
}

const l1 = await lead(alpha.id, 'NEW', 'website', '2025-03-05T09:00:00Z')
await lead(alpha.id, 'CONTACTED', 'email', '2025-03-10T09:00:00Z')
const l3 = await lead(alpha.id, 'WON', 'referral', '2025-03-12T09:00:00Z')
await lead(alpha.id, 'LOST', 'website', '2025-03-20T09:00:00Z')
await lead(alpha.id, 'WON', 'website', '2025-02-15T09:00:00Z')
await lead(alpha.id, 'QUALIFIED', 'other', '2025-04-02T09:00:00Z')
const b1 = await lead(beta.id, 'NEW', 'website', '2025-03-06T09:00:00Z')
await lead(beta.id, 'WON', 'email', '2025-03-07T09:00:00Z')
await lead(null, 'NEW', 'website', '2025-03-08T09:00:00Z')
await lead(null, 'PROPOSAL', 'website', '2024-12-01T09:00:00Z')

for (const [leadId, type, at] of [
  [l1, 'NOTE', '2025-03-06T10:00:00Z'],
  [l1, 'CALL', '2025-03-07T10:00:00Z'],
  [l3, 'EMAIL', '2025-02-01T10:00:00Z'],
  [b1, 'NOTE', '2025-03-06T10:00:00Z'],
]) {
  await q(`INSERT INTO activities (lead_id, type, description, created_at) VALUES ($1, $2, 'Private activity text', $3)`, [
    leadId,
    type,
    at,
  ])
}

const companyA = await insertId(
  `INSERT INTO companies (organization_id, name, notes, created_at) VALUES ($1, 'Alpha Co', 'Private company note', $2) RETURNING id`,
  [alpha.id, '2025-03-03T00:00:00Z'],
)
await q(`INSERT INTO companies (organization_id, name, created_at) VALUES ($1, 'Alpha Old Co', '2024-01-01T00:00:00Z')`, [alpha.id])
await q(`INSERT INTO companies (organization_id, name, created_at) VALUES ($1, 'Beta Co', '2025-03-03T00:00:00Z')`, [beta.id])
await q(
  `INSERT INTO contacts (organization_id, company_id, first_name, email, created_at)
   VALUES ($1, $2, 'Cora', 'cora-secret@example.test', '2025-03-04T00:00:00Z')`,
  [alpha.id, companyA],
)

async function project(org: string, slug: string, status: string, createdAt: string) {
  return insertId(
    `INSERT INTO projects (organization_id, name, slug, status, description, created_at, updated_at)
     VALUES ($1, $2, $2, $3, 'Internal project description', $4, $4) RETURNING id`,
    [org, slug, status, createdAt],
  )
}
const p1 = await project(alpha.id, 'alpha-active', 'ACTIVE', '2025-03-02T00:00:00Z')
const p2 = await project(alpha.id, 'alpha-done', 'COMPLETED', '2024-06-01T00:00:00Z')
await project(alpha.id, 'alpha-cancelled', 'CANCELLED', '2025-03-15T00:00:00Z')
await project(alpha.id, 'alpha-planned', 'PLANNED', '2025-01-10T00:00:00Z')
const p5 = await project(beta.id, 'beta-active', 'ACTIVE', '2025-03-02T00:00:00Z')

let position = 0
async function milestone(projectId: string, status: string, dueAt: string | null, completedAt: string | null = null) {
  position += 1
  await q(
    `INSERT INTO project_milestones (project_id, title, status, position, due_at, completed_at)
     VALUES ($1, 'Milestone', $2, $3, $4, $5)`,
    [projectId, status, position, dueAt, completedAt],
  )
}
await milestone(p1, 'COMPLETED', '2025-03-15T00:00:00Z', '2025-03-10T00:00:00Z')
await milestone(p2, 'COMPLETED', null, '2024-07-01T00:00:00Z')
await milestone(p1, 'ACTIVE', '2024-01-01T00:00:00Z')
await milestone(p1, 'PLANNED', '2999-01-01T00:00:00Z')
await milestone(p1, 'CANCELLED', '2024-01-01T00:00:00Z')
await milestone(p1, 'PLANNED', null)
await milestone(p5, 'ACTIVE', '2024-01-01T00:00:00Z')

let ticketNumber = 900000
async function ticket(
  org: string,
  status: string,
  priority: string,
  category: string,
  createdAt: string,
  resolvedAt: string | null = null,
  closedAt: string | null = null,
) {
  ticketNumber += 1
  await q(
    `INSERT INTO support_tickets (organization_id, ticket_number, subject, status, priority, category, creator_type,
                                  created_at, updated_at, last_message_at, resolved_at, closed_at)
     VALUES ($1, $2, 'Private ticket subject', $3, $4, $5, 'STAFF', $6, $6, $6, $7, $8)`,
    [org, `SUP-${ticketNumber}`, status, priority, category, createdAt, resolvedAt, closedAt],
  )
}
await ticket(alpha.id, 'NEW', 'HIGH', 'TECHNICAL', '2025-03-03T10:00:00Z')
await ticket(alpha.id, 'OPEN', 'NORMAL', 'BILLING', '2025-03-04T10:00:00Z')
await ticket(alpha.id, 'PENDING', 'URGENT', 'TECHNICAL', '2025-02-20T10:00:00Z')
await ticket(alpha.id, 'RESOLVED', 'NORMAL', 'GENERAL', '2025-03-05T00:00:00Z', '2025-03-05T02:00:00Z')
await ticket(alpha.id, 'CLOSED', 'LOW', 'ACCESS', '2025-03-01T00:00:00Z', '2025-03-02T00:00:00Z', '2025-03-03T00:00:00Z')
await ticket(alpha.id, 'RESOLVED', 'HIGH', 'TECHNICAL', '2025-01-01T00:00:00Z', '2025-01-02T00:00:00Z')
await ticket(beta.id, 'NEW', 'HIGH', 'TECHNICAL', '2025-03-03T10:00:00Z')
await ticket(delta.id, 'NEW', 'LOW', 'GENERAL', '2025-03-03T10:00:00Z')

async function account(org: string, currency: string) {
  return insertId(
    `INSERT INTO commercial_accounts (organization_id, name, currency, billing_email, billing_address)
     VALUES ($1, $2, $3, 'billing-secret@example.test', 'Private address') RETURNING id`,
    [org, `Account ${currency}`, currency],
  )
}
const alphaUsd = await account(alpha.id, 'USD')
const alphaEur = await account(alpha.id, 'EUR')
const betaUsd = await account(beta.id, 'USD')

let documentNumber = 0
async function proposal(
  org: string,
  acct: string,
  currency: string,
  status: string,
  total: string,
  dates: { sent?: string; accepted?: string; rejected?: string },
) {
  documentNumber += 1
  await q(
    `INSERT INTO proposals (organization_id, commercial_account_id, proposal_number, title, status, currency,
                            subtotal, discount, tax, total, notes, sent_at, accepted_at, rejected_at)
     VALUES ($1, $2, $3, 'Proposal', $4, $5, $6, 0, 0, $6, 'Private proposal note', $7, $8, $9)`,
    [org, acct, `PRO-T${documentNumber}`, status, currency, total, dates.sent ?? null, dates.accepted ?? null, dates.rejected ?? null],
  )
}
await proposal(alpha.id, alphaUsd, 'USD', 'ACCEPTED', '1000.10', { sent: '2025-03-02T00:00:00Z', accepted: '2025-03-09T00:00:00Z' })
await proposal(alpha.id, alphaUsd, 'USD', 'REJECTED', '500.00', { sent: '2025-03-03T00:00:00Z', rejected: '2025-03-10T00:00:00Z' })
await proposal(alpha.id, alphaUsd, 'USD', 'SENT', '200.00', { sent: '2025-03-20T00:00:00Z' })
await proposal(alpha.id, alphaUsd, 'USD', 'DRAFT', '50.00', {})
await proposal(alpha.id, alphaEur, 'EUR', 'ACCEPTED', '300.05', { sent: '2025-01-05T00:00:00Z', accepted: '2025-03-11T00:00:00Z' })
await proposal(beta.id, betaUsd, 'USD', 'SENT', '900.00', { sent: '2025-03-04T00:00:00Z' })

async function contract(org: string, acct: string, status: string, signedAt: string | null, sharedAt: string | null) {
  documentNumber += 1
  await q(
    `INSERT INTO contracts (organization_id, commercial_account_id, contract_number, title, status, signed_at, shared_at, notes)
     VALUES ($1, $2, $3, 'Contract', $4, $5, $6, 'Private contract note')`,
    [org, acct, `CON-T${documentNumber}`, status, signedAt, sharedAt],
  )
}
await contract(alpha.id, alphaUsd, 'ACTIVE', '2025-03-15T00:00:00Z', '2025-03-14T00:00:00Z')
await contract(alpha.id, alphaUsd, 'DRAFT', null, null)
await contract(alpha.id, alphaUsd, 'EXPIRED', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z')

async function invoice(
  org: string,
  acct: string,
  currency: string,
  status: string,
  total: string,
  paid: string,
  due: string,
  issuedAt: string | null,
) {
  documentNumber += 1
  const day = issuedAt ? issuedAt.slice(0, 10) : null
  return insertId(
    `INSERT INTO invoices (organization_id, commercial_account_id, invoice_number, status, currency, issue_date, due_date,
                           subtotal, discount, tax, total, amount_paid, amount_due, issued_at, notes)
     VALUES ($1, $2, $3, $4, $5, $6::date, $6::date + 30, $7, 0, 0, $7, $8, $9, $10, 'Private invoice note') RETURNING id`,
    [org, acct, `INV-T${documentNumber}`, status, currency, day, total, paid, due, issuedAt],
  )
}
const i1 = await invoice(alpha.id, alphaUsd, 'USD', 'PAID', '1000.10', '1000.10', '0.00', '2025-03-05T00:00:00Z')
const i2 = await invoice(alpha.id, alphaUsd, 'USD', 'PARTIALLY_PAID', '500.00', '200.00', '300.00', '2025-03-06T00:00:00Z')
const i3 = await invoice(alpha.id, alphaUsd, 'USD', 'OVERDUE', '250.25', '10.00', '240.25', '2025-02-01T00:00:00Z')
const i4 = await invoice(alpha.id, alphaEur, 'EUR', 'PARTIALLY_PAID', '100.10', '0.30', '99.80', '2025-03-07T00:00:00Z')
await invoice(alpha.id, alphaUsd, 'USD', 'VOID', '999.99', '0.00', '999.99', '2025-03-08T00:00:00Z')
await invoice(alpha.id, alphaUsd, 'USD', 'DRAFT', '10.00', '0.00', '10.00', null)
await invoice(beta.id, betaUsd, 'USD', 'ISSUED', '777.77', '0.00', '777.77', '2025-03-05T00:00:00Z')

async function payment(
  org: string,
  acct: string,
  invoiceId: string,
  currency: string,
  status: string,
  amount: string,
  createdAt: string,
  paidAt: string | null,
  refundedAt: string | null = null,
) {
  documentNumber += 1
  await q(
    `INSERT INTO payments (organization_id, commercial_account_id, invoice_id, payment_number, amount, currency, status, method,
                           provider, provider_reference, paid_at, refunded_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'CARD', 'fixture-provider', $8, $9, $10, $11)`,
    [org, acct, invoiceId, `PAY-T${documentNumber}`, amount, currency, status, SECRET_PROVIDER_REF, paidAt, refundedAt, createdAt],
  )
}
await payment(alpha.id, alphaUsd, i1, 'USD', 'SUCCEEDED', '1000.10', '2025-03-06T00:00:00Z', '2025-03-06T00:00:00Z')
await payment(alpha.id, alphaUsd, i2, 'USD', 'SUCCEEDED', '200.00', '2025-03-07T00:00:00Z', '2025-03-07T00:00:00Z')
await payment(alpha.id, alphaUsd, i2, 'USD', 'REFUNDED', '50.00', '2025-03-07T00:00:00Z', '2025-03-07T00:00:00Z', '2025-03-08T00:00:00Z')
await payment(alpha.id, alphaUsd, i3, 'USD', 'FAILED', '25.00', '2025-03-09T00:00:00Z', null)
await payment(alpha.id, alphaEur, i4, 'EUR', 'SUCCEEDED', '0.10', '2025-03-10T00:00:00Z', '2025-03-10T00:00:00Z')
await payment(alpha.id, alphaEur, i4, 'EUR', 'SUCCEEDED', '0.20', '2025-03-10T00:00:00Z', '2025-03-10T00:00:00Z')
await payment(alpha.id, alphaUsd, i3, 'USD', 'SUCCEEDED', '10.00', '2025-02-15T00:00:00Z', '2025-02-15T00:00:00Z')

await setStaffUserStatus(ctx.pool, disabledManagerA.id, 'DISABLED')
await setClientUserStatus(ctx.pool, clientDisabled.id, 'DISABLED')

// ---------------------------------------------------------------------------------------------

const staffGet = (actor: Actor, path: string) => api(actor.cookie, 'GET', `/staff/analytics/${path}`)
const clientGet = (actor: Actor, query = '') => api(actor.cookie, 'GET', `/client/analytics/summary${query}`)
const dataOf = (response: { body: Body }) => response.body.data as Body & Record<string, any>

const zeroMilestones = { PLANNED: 0, ACTIVE: 0, COMPLETED: 0, CANCELLED: 0 }
const zeroPriorities = { LOW: 0, NORMAL: 0, HIGH: 0, URGENT: 0 }

function assertNoLeak(body: unknown, label: string) {
  const text = JSON.stringify(body)
  assert.doesNotMatch(text, UUID, `${label}: UUID`)
  for (const secret of [
    SECRET_EMAIL,
    SECRET_NOTE,
    SECRET_PROVIDER_REF,
    'fixture-provider',
    'Private',
    'billing-secret',
    'cora-secret',
    'password',
    'storage',
  ]) {
    assert.equal(text.includes(secret), false, `${label}: ${secret}`)
  }
}

// ---------------------------------------------------------------------------------------------
// Date ranges
// ---------------------------------------------------------------------------------------------

test('presets resolve to whole UTC days on the server', () => {
  const now = new Date('2026-05-15T13:45:00Z')
  const view = (preset: Parameters<typeof resolveRange>[0]['preset']) => {
    const range = resolveRange({ preset }, now)
    return [range.from, range.to, range.days, range.bucket]
  }
  assert.deepEqual(view('TODAY'), ['2026-05-15', '2026-05-15', 1, 'day'])
  assert.deepEqual(view('LAST_7_DAYS'), ['2026-05-09', '2026-05-15', 7, 'day'])
  assert.deepEqual(view('LAST_30_DAYS'), ['2026-04-16', '2026-05-15', 30, 'day'])
  assert.deepEqual(view('LAST_90_DAYS'), ['2026-02-15', '2026-05-15', 90, 'week'])
  assert.deepEqual(view('THIS_MONTH'), ['2026-05-01', '2026-05-15', 15, 'day'])
  assert.deepEqual(view('LAST_MONTH'), ['2026-04-01', '2026-04-30', 30, 'day'])
  assert.deepEqual(view('THIS_QUARTER'), ['2026-04-01', '2026-05-15', 45, 'week'])
  assert.deepEqual(view('THIS_YEAR'), ['2026-01-01', '2026-05-15', 135, 'month'])
  assert.deepEqual(view(undefined), ['2026-04-16', '2026-05-15', 30, 'day'], 'default is LAST_30_DAYS')

  const january = resolveRange({ preset: 'LAST_MONTH' }, new Date('2026-01-10T00:00:00Z'))
  assert.deepEqual([january.from, january.to, january.days], ['2025-12-01', '2025-12-31', 31])
  const lateUtc = resolveRange({ preset: 'TODAY' }, new Date('2026-05-15T23:59:59.999Z'))
  assert.equal(lateUtc.from, '2026-05-15')

  const custom = resolveRange({ preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-31' }, now)
  assert.equal(custom.start, '2025-03-01T00:00:00.000Z')
  assert.equal(custom.end, '2025-04-01T00:00:00.000Z', 'end is exclusive midnight after `to`')
  assert.equal(custom.asOf, '2026-05-15T13:45:00.000Z')
  assert.equal(resolveRange({ preset: 'CUSTOM', from: '2024-01-01', to: '2024-12-31' }, now).days, 366)
})

test('custom ranges are validated and bounded', () => {
  const now = new Date('2026-05-15T12:00:00Z')
  const bad: Array<[Parameters<typeof resolveRange>[0], RegExp]> = [
    [{ preset: 'CUSTOM' }, /both from and to/],
    [{ preset: 'CUSTOM', from: '2025-03-01' }, /both from and to/],
    [{ preset: 'CUSTOM', from: '2025-02-30', to: '2025-03-01' }, /real calendar dates/],
    [{ preset: 'CUSTOM', from: '2025-3-1', to: '2025-03-02' }, /real calendar dates/],
    [{ preset: 'CUSTOM', from: '2025-03-02', to: '2025-03-01' }, /not be after/],
    [{ preset: 'CUSTOM', from: '1999-12-31', to: '2000-01-02' }, /before 2000-01-01/],
    [{ preset: 'CUSTOM', from: '2026-05-10', to: '2026-05-16' }, /future/],
    [{ preset: 'CUSTOM', from: '2023-01-01', to: '2024-01-02' }, /exceed 366/],
    [{ preset: 'LAST_7_DAYS', from: '2025-03-01', to: '2025-03-02' }, /only accepted with preset=CUSTOM/],
    [{ from: '2025-03-01' }, /only accepted with preset=CUSTOM/],
  ]
  for (const [input, message] of bad) {
    assert.throws(() => resolveRange(input, now), (error: Error & { status?: number }) => {
      assert.equal(error.status, 400, JSON.stringify(input))
      assert.match(error.message, message)
      return true
    })
  }
  assert.equal(resolveRange({ preset: 'CUSTOM', from: '2026-05-15', to: '2026-05-15' }, now).days, 1, 'today is allowed')
})

test('series buckets match PostgreSQL date_trunc (weeks start Monday)', () => {
  assert.deepEqual(bucketStarts({ from: '2025-03-05', to: '2025-03-18', bucket: 'week' }), [
    '2025-03-03',
    '2025-03-10',
    '2025-03-17',
  ])
  assert.deepEqual(bucketStarts({ from: '2025-01-15', to: '2025-03-02', bucket: 'month' }), [
    '2025-01-01',
    '2025-02-01',
    '2025-03-01',
  ])
  assert.equal(bucketStarts({ from: '2025-03-01', to: '2025-03-31', bucket: 'day' }).length, 31)
})

test('rates keep their parts and are undefined (null) without a denominator', () => {
  assert.deepEqual(rate(1, 2), { numerator: 1, denominator: 2, percent: 50 })
  assert.deepEqual(rate(2, 3), { numerator: 2, denominator: 3, percent: 66.7 })
  assert.deepEqual(rate(0, 0), { numerator: 0, denominator: 0, percent: null })
  assert.deepEqual(rate(0, 4), { numerator: 0, denominator: 4, percent: 0 })
})

test('forged, malformed, and unknown query parameters are rejected with 400', async () => {
  const cases = [
    'preset=FOREVER',
    'preset=CUSTOM',
    'preset=CUSTOM&from=2025-02-30&to=2025-03-01',
    'preset=CUSTOM&from=2025-03-10&to=2025-03-01',
    'preset=CUSTOM&from=2020-01-01&to=2025-01-01',
    'preset=CUSTOM&from=2025-03-01&to=2999-01-01',
    'preset=CUSTOM&from=2025-03-01T00:00Z&to=2025-03-02',
    `preset=CUSTOM&from=${encodeURIComponent("2025-03-01'; DROP TABLE leads;--")}&to=2025-03-02`,
    'preset=CUSTOM&from[]=2025-03-01&to=2025-03-02',
    'from=2025-03-01&to=2025-03-02',
    'staffUserId=00000000-0000-4000-8000-000000000000',
    'companyId=00000000-0000-4000-8000-000000000000',
    'projectId=00000000-0000-4000-8000-000000000000',
    'status=WON',
    'organizationId=not-a-uuid',
    'limit=100000',
  ]
  for (const query of cases) {
    const response = await staffGet(managerA, `dashboard?${query}`)
    assert.equal(response.status, 400, query)
  }
  const client = await clientGet(clientAlpha, '?preset=CUSTOM&from=2025-03-01&to=2999-01-01')
  assert.equal(client.status, 400)
  const leads = await q<{ count: string }>('SELECT count(*)::text AS count FROM leads')
  assert.equal(leads.rows[0].count, '10', 'nothing was dropped')
})

// ---------------------------------------------------------------------------------------------
// Staff metrics with exact values
// ---------------------------------------------------------------------------------------------

test('dashboard metrics for an Alpha manager (organization filter)', async () => {
  const response = await staffGet(managerA, `dashboard?${MARCH}&organizationId=${alpha.id}`)
  assert.equal(response.status, 200, JSON.stringify(response.body))
  const data = dataOf(response)
  assert.deepEqual(data.range, {
    preset: 'CUSTOM',
    from: '2025-03-01',
    to: '2025-03-31',
    days: 31,
    bucket: 'day',
    asOf: data.range.asOf,
    timezone: 'UTC',
  })
  assert.deepEqual(data.scope, { kind: 'ORGANIZATION', organization: { name: 'Alpha Analytics', slug: 'alpha-analytics' } })
  assert.deepEqual(data.crm, {
    totalLeads: 6,
    openLeads: 3,
    pipeline: { NEW: 1, CONTACTED: 1, QUALIFIED: 1, DISCOVERY: 0, PROPOSAL: 0, WON: 2, LOST: 1 },
    createdInPeriod: 4,
    wonOfCreated: 1,
    lostOfCreated: 1,
    winRate: { numerator: 1, denominator: 2, percent: 50 },
  })
  assert.deepEqual(data.projects, {
    total: 4,
    planned: 1,
    active: 1,
    onHold: 0,
    completed: 1,
    cancelled: 1,
    milestoneCompletion: { numerator: 2, denominator: 5, percent: 40 },
    overdueMilestones: 1,
  })
  assert.deepEqual(data.support, {
    open: 3,
    new: 1,
    pending: 1,
    openByPriority: { LOW: 0, NORMAL: 1, HIGH: 1, URGENT: 1 },
    createdInPeriod: 4,
    resolvedInPeriod: 2,
    closedInPeriod: 1,
  })
  assert.deepEqual(data.commercial, {
    proposals: { sentInPeriod: 3, acceptedInPeriod: 2 },
    contracts: { active: 1 },
    invoices: {
      issuedInPeriod: 4,
      invoicedInPeriod: [
        { currency: 'EUR', amount: '100.10', count: 1 },
        { currency: 'USD', amount: '1500.10', count: 2 },
      ],
      outstanding: [
        { currency: 'EUR', amount: '99.80', count: 1 },
        { currency: 'USD', amount: '540.25', count: 2 },
      ],
    },
    payments: {
      receivedInPeriod: [
        { currency: 'EUR', amount: '0.30', count: 2 },
        { currency: 'USD', amount: '1200.10', count: 2 },
      ],
    },
  })
  assertNoLeak(response.body, 'dashboard')
})

test('CRM metrics: cohort funnel, precise denominators, unassigned intake', async () => {
  const response = await staffGet(managerA, `crm?${MARCH}`)
  assert.equal(response.status, 200, JSON.stringify(response.body))
  const data = dataOf(response)
  assert.deepEqual(data.scope, { kind: 'ALL', organization: null })
  assert.deepEqual(data.leads.current, {
    total: 8,
    open: 5,
    byStatus: { NEW: 2, CONTACTED: 1, QUALIFIED: 1, DISCOVERY: 0, PROPOSAL: 1, WON: 2, LOST: 1 },
  })
  assert.deepEqual(data.leads.period, {
    created: 5,
    byStatus: { NEW: 2, CONTACTED: 1, QUALIFIED: 0, DISCOVERY: 0, PROPOSAL: 0, WON: 1, LOST: 1 },
    bySource: { website: 3, email: 1, referral: 1, other: 0 },
    won: 1,
    lost: 1,
    winRate: { numerator: 1, denominator: 2, percent: 50 },
  })
  assert.deepEqual(data.companies, { total: 2, createdInPeriod: 1 })
  assert.deepEqual(data.contacts, { total: 1, createdInPeriod: 1 })
  assert.deepEqual(data.activities, { period: { total: 2, byType: { NOTE: 1, EMAIL: 0, CALL: 1, MEETING: 0, STATUS_CHANGE: 0 } } })
  assert.equal(data.series.bucket, 'day')
  assert.equal(data.series.points.length, 31)
  const nonZero = data.series.points.filter((point: { leadsCreated: number }) => point.leadsCreated > 0)
  assert.deepEqual(nonZero, [
    { start: '2025-03-05', leadsCreated: 1 },
    { start: '2025-03-08', leadsCreated: 1 },
    { start: '2025-03-10', leadsCreated: 1 },
    { start: '2025-03-12', leadsCreated: 1 },
    { start: '2025-03-20', leadsCreated: 1 },
  ])
  assert.deepEqual(data.byOrganization, [
    { organization: 'Alpha Analytics', slug: 'alpha-analytics', totalLeads: 6, openLeads: 3, createdInPeriod: 4, wonOfCreated: 1, lostOfCreated: 1 },
    { organization: 'Unassigned intake', slug: null, totalLeads: 2, openLeads: 2, createdInPeriod: 1, wonOfCreated: 0, lostOfCreated: 0 },
  ])

  const unassigned = dataOf(await staffGet(managerA, `crm?${MARCH}&organizationId=unassigned`))
  assert.deepEqual(unassigned.scope, { kind: 'UNASSIGNED', organization: null })
  assert.equal(unassigned.leads.current.total, 2)
  assert.equal(unassigned.companies.total, 0)
  assertNoLeak(response.body, 'crm')
})

test('project metrics: completion excludes cancelled, overdue uses now', async () => {
  const response = await staffGet(managerA, `projects?${MARCH}`)
  assert.equal(response.status, 200)
  const data = dataOf(response)
  assert.deepEqual(data.projects, {
    current: { total: 4, byStatus: { PLANNED: 1, ACTIVE: 1, ON_HOLD: 0, COMPLETED: 1, CANCELLED: 1 } },
    period: { created: 2 },
  })
  assert.deepEqual(data.milestones, {
    current: {
      total: 6,
      byStatus: { PLANNED: 2, ACTIVE: 1, COMPLETED: 2, CANCELLED: 1 },
      overdue: 1,
      completion: { numerator: 2, denominator: 5, percent: 40 },
    },
    period: { completed: 1 },
  })
  const created = data.series.points.filter((point: { projectsCreated: number }) => point.projectsCreated > 0)
  assert.deepEqual(
    created.map((point: { start: string; projectsCreated: number }) => [point.start, point.projectsCreated]),
    [
      ['2025-03-02', 1],
      ['2025-03-15', 1],
    ],
  )
  assert.deepEqual(data.byOrganization, [
    {
      organization: 'Alpha Analytics',
      slug: 'alpha-analytics',
      totalProjects: 4,
      planned: 1,
      active: 1,
      onHold: 0,
      completed: 1,
      cancelled: 1,
      milestones: 6,
      milestonesCompleted: 2,
      overdueMilestones: 1,
      milestonesCompletedInPeriod: 1,
    },
  ])
  assertNoLeak(response.body, 'projects')
})

test('support metrics: resolution time is resolved_at − created_at over the period', async () => {
  const response = await staffGet(managerA, `support?${MARCH}`)
  assert.equal(response.status, 200)
  const data = dataOf(response)
  assert.deepEqual(data.tickets.current, {
    total: 6,
    open: 3,
    byStatus: { NEW: 1, OPEN: 1, PENDING: 1, RESOLVED: 2, CLOSED: 1 },
    openByPriority: { LOW: 0, NORMAL: 1, HIGH: 1, URGENT: 1 },
  })
  assert.deepEqual(data.tickets.period, {
    created: 4,
    byPriority: { LOW: 1, NORMAL: 2, HIGH: 1, URGENT: 0 },
    byCategory: { GENERAL: 1, PROJECT: 0, TECHNICAL: 1, BILLING: 1, ACCESS: 1, OTHER: 0 },
    resolved: 2,
    closed: 1,
    // (2 h + 24 h) / 2 = 13 h
    resolution: { sampleSize: 2, averageSeconds: 46800 },
    // These fixture tickets have no staff replies, so there is no first response to average.
    firstResponse: { sampleSize: 0, averageSeconds: null },
  })
  const points = data.series.points.filter((point: { created: number; resolved: number }) => point.created || point.resolved)
  assert.deepEqual(points, [
    { start: '2025-03-01', created: 1, resolved: 0 },
    { start: '2025-03-02', created: 0, resolved: 1 },
    { start: '2025-03-03', created: 1, resolved: 0 },
    { start: '2025-03-04', created: 1, resolved: 0 },
    { start: '2025-03-05', created: 1, resolved: 1 },
  ])
  assert.deepEqual(data.byOrganization, [
    {
      organization: 'Alpha Analytics',
      slug: 'alpha-analytics',
      createdInPeriod: 4,
      resolvedInPeriod: 2,
      open: 3,
      pending: 1,
      averageResolutionSeconds: 46800,
    },
  ])
  assertNoLeak(response.body, 'support')
})

test('commercial metrics use P12 semantics and exact NUMERIC strings', async () => {
  const response = await staffGet(managerA, `commercial?${MARCH}`)
  assert.equal(response.status, 200, JSON.stringify(response.body))
  const data = dataOf(response)
  assert.deepEqual(data.proposals, {
    current: { byStatus: { DRAFT: 1, SENT: 1, VIEWED: 0, ACCEPTED: 2, REJECTED: 1, EXPIRED: 0, CANCELLED: 0 } },
    period: {
      sent: 3,
      accepted: 2,
      rejected: 1,
      acceptance: { numerator: 2, denominator: 3, percent: 66.7 },
      acceptedValue: [
        { currency: 'EUR', amount: '300.05', count: 1 },
        { currency: 'USD', amount: '1000.10', count: 1 },
      ],
    },
  })
  assert.deepEqual(data.contracts, {
    current: {
      byStatus: { DRAFT: 1, PENDING_SIGNATURE: 0, ACTIVE: 1, EXPIRED: 1, TERMINATED: 0, CANCELLED: 0 },
      active: 1,
    },
    period: { signed: 1 },
  })
  assert.deepEqual(data.invoices, {
    current: {
      byStatus: { DRAFT: 1, ISSUED: 0, PARTIALLY_PAID: 2, PAID: 1, OVERDUE: 1, VOID: 1, CANCELLED: 0 },
      outstanding: [
        { currency: 'EUR', amount: '99.80', count: 1 },
        { currency: 'USD', amount: '540.25', count: 2 },
      ],
      overdue: [{ currency: 'USD', amount: '240.25', count: 1 }],
    },
    period: {
      issued: 4,
      invoiced: [
        { currency: 'EUR', amount: '100.10', count: 1 },
        { currency: 'USD', amount: '1500.10', count: 2 },
      ],
    },
  })
  assert.deepEqual(data.payments, {
    current: { byStatus: { PENDING: 0, SUCCEEDED: 5, FAILED: 1, CANCELLED: 0, REFUNDED: 1 } },
    period: {
      recorded: 6,
      byStatus: { PENDING: 0, SUCCEEDED: 4, FAILED: 1, CANCELLED: 0, REFUNDED: 1 },
      // 0.10 + 0.20 is exactly 0.30 because PostgreSQL sums NUMERIC.
      received: [
        { currency: 'EUR', amount: '0.30', count: 2 },
        { currency: 'USD', amount: '1200.10', count: 2 },
      ],
      refunded: [{ currency: 'USD', amount: '50.00', count: 1 }],
    },
  })
  const paid = data.series.paymentsReceived.points.filter((point: { paymentsReceived: number }) => point.paymentsReceived > 0)
  assert.deepEqual(paid, [
    { start: '2025-03-06', paymentsReceived: 1 },
    { start: '2025-03-07', paymentsReceived: 1 },
    { start: '2025-03-10', paymentsReceived: 2 },
  ])
  assert.deepEqual(data.byOrganization, [
    {
      organization: 'Alpha Analytics',
      slug: 'alpha-analytics',
      currency: 'EUR',
      invoicesIssued: 1,
      invoiced: '100.10',
      received: '0.30',
      refunded: '0.00',
      outstanding: '99.80',
      overdue: '0.00',
    },
    {
      organization: 'Alpha Analytics',
      slug: 'alpha-analytics',
      currency: 'USD',
      invoicesIssued: 3,
      invoiced: '1500.10',
      received: '1200.10',
      refunded: '50.00',
      outstanding: '540.25',
      overdue: '240.25',
    },
  ])
  assert.equal(JSON.stringify(data).includes('777.77'), false, 'Beta money never appears')
  assertNoLeak(response.body, 'commercial')
})

test('organization filtering aggregates only authorized memberships', async () => {
  const both = dataOf(await staffGet(managerAB, `support?${MARCH}`))
  assert.equal(both.tickets.current.total, 7)
  assert.equal(both.tickets.current.open, 4)
  assert.deepEqual(
    both.byOrganization.map((row: { organization: string; open: number }) => [row.organization, row.open]),
    [
      ['Alpha Analytics', 3],
      ['Beta Analytics', 1],
    ],
  )
  const onlyBeta = dataOf(await staffGet(managerAB, `support?${MARCH}&organizationId=${beta.id}`))
  assert.equal(onlyBeta.tickets.current.total, 1)
  assert.deepEqual(onlyBeta.scope, { kind: 'ORGANIZATION', organization: { name: 'Beta Analytics', slug: 'beta-analytics' } })
  const betaCommercial = dataOf(await staffGet(managerB, `commercial?${MARCH}`))
  assert.deepEqual(betaCommercial.invoices.current.outstanding, [{ currency: 'USD', amount: '777.77', count: 1 }])
  const unassignedCommercial = dataOf(await staffGet(managerAB, `commercial?${MARCH}&organizationId=unassigned`))
  assert.deepEqual(unassignedCommercial.invoices.current.outstanding, [])
  assert.deepEqual(unassignedCommercial.byOrganization, [])
})

// ---------------------------------------------------------------------------------------------
// Security cases
// ---------------------------------------------------------------------------------------------

test('staff Alpha cannot read Beta analytics (forged organizationId is refused)', async () => {
  for (const path of ['dashboard', 'crm', 'projects', 'support', 'commercial', 'reports/crm', 'reports/crm/export.csv']) {
    const response = await staffGet(managerA, `${path}?${MARCH}&organizationId=${beta.id}`)
    assert.equal(response.status, 400, path)
    assert.match(JSON.stringify(response.body), /not in your authorized scope/)
  }
  const unknown = await staffGet(managerA, `dashboard?organizationId=${crypto.randomUUID()}`)
  assert.equal(unknown.status, 400)
})

test('ADMIN with zero memberships sees zero organization analytics', async () => {
  const dashboard = dataOf(await staffGet(adminNoMemberships, `dashboard?${MARCH}`))
  // Only unassigned CRM intake is visible, exactly as in the P5 CRM rules.
  assert.equal(dashboard.crm.totalLeads, 2)
  assert.equal(dashboard.crm.createdInPeriod, 1)
  assert.deepEqual(dashboard.projects, {
    total: 0,
    planned: 0,
    active: 0,
    onHold: 0,
    completed: 0,
    cancelled: 0,
    milestoneCompletion: { numerator: 0, denominator: 0, percent: null },
    overdueMilestones: 0,
  })
  assert.deepEqual(dashboard.support, {
    open: 0,
    new: 0,
    pending: 0,
    openByPriority: zeroPriorities,
    createdInPeriod: 0,
    resolvedInPeriod: 0,
    closedInPeriod: 0,
  })
  assert.deepEqual(dashboard.commercial, {
    proposals: { sentInPeriod: 0, acceptedInPeriod: 0 },
    contracts: { active: 0 },
    invoices: { issuedInPeriod: 0, invoicedInPeriod: [], outstanding: [] },
    payments: { receivedInPeriod: [] },
  })
  const crm = dataOf(await staffGet(adminNoMemberships, `crm?${MARCH}`))
  assert.deepEqual(crm.byOrganization, [
    { organization: 'Unassigned intake', slug: null, totalLeads: 2, openLeads: 2, createdInPeriod: 1, wonOfCreated: 0, lostOfCreated: 0 },
  ])
  assert.deepEqual(crm.companies, { total: 0, createdInPeriod: 0 })
  const projects = dataOf(await staffGet(adminNoMemberships, `projects?${MARCH}`))
  assert.deepEqual(projects.byOrganization, [])
  assert.deepEqual(projects.milestones.current.byStatus, zeroMilestones)
  const commercial = dataOf(await staffGet(adminNoMemberships, `commercial?${MARCH}`))
  assert.deepEqual(commercial.byOrganization, [])
  const report = dataOf(await staffGet(adminNoMemberships, `reports/organizations?${MARCH}`))
  assert.deepEqual(report.report.rows, [])
  const forged = await staffGet(adminNoMemberships, `dashboard?organizationId=${alpha.id}`)
  assert.equal(forged.status, 400)
})

test('RBAC: VIEWER has no analytics, STAFF reads the dashboard only, SALES lacks commercial analytics', async () => {
  const paths = ['dashboard', 'crm', 'projects', 'support', 'commercial', 'reports/organizations', 'reports/crm/export.csv']
  for (const path of paths) assert.equal((await staffGet(viewerA, `${path}?${MARCH}`)).status, 403, `VIEWER ${path}`)

  const agent = await staffGet(agentA, `dashboard?${MARCH}`)
  assert.equal(agent.status, 200)
  const agentData = dataOf(agent)
  assert.equal(agentData.crm.totalLeads, 8)
  assert.equal(agentData.support.open, 3)
  assert.equal(agentData.projects, null)
  assert.equal(agentData.commercial, null)
  for (const path of ['crm', 'projects', 'support', 'commercial', 'reports/crm', 'reports/support/export.csv']) {
    assert.equal((await staffGet(agentA, `${path}?${MARCH}`)).status, 403, `STAFF ${path}`)
  }
  const agentReport = dataOf(await staffGet(agentA, `reports/organizations?${MARCH}`))
  assert.deepEqual(
    agentReport.report.columns.map((column: { key: string }) => column.key),
    ['organization', 'openLeads', 'leadsCreated', 'openTickets', 'ticketsCreated'],
  )
  assert.deepEqual(agentReport.report.rows, [
    { organization: 'Alpha Analytics', openLeads: 3, leadsCreated: 4, openTickets: 3, ticketsCreated: 4 },
  ])

  const sales = dataOf(await staffGet(salesA, `dashboard?${MARCH}`))
  assert.equal(sales.commercial, null, 'SALES reads proposals but not commercial analytics')
  assert.equal(sales.support, null)
  assert.equal(sales.projects, null)
  assert.equal(sales.crm.totalLeads, 8)
  assert.equal((await staffGet(salesA, `crm?${MARCH}`)).status, 200)
  for (const path of ['commercial', 'support', 'projects', 'reports/commercial', 'reports/commercial/export.csv']) {
    assert.equal((await staffGet(salesA, `${path}?${MARCH}`)).status, 403, `SALES ${path}`)
  }
})

test('code and database analytics grants agree', async () => {
  const result = await q<{ role: string; key: string }>(
    `SELECT r.key AS role, p.key FROM role_permissions rp
     JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
     WHERE p.key LIKE 'analytics.%' ORDER BY r.key, p.key`,
  )
  for (const role of Object.keys(ROLE_PERMISSIONS) as RoleKey[]) {
    const db = result.rows.filter((row) => row.role === role).map((row) => row.key).sort()
    const code = ROLE_PERMISSIONS[role].filter((key) => key.startsWith('analytics.')).sort()
    assert.deepEqual(db, code, role)
  }
  assert.deepEqual(ROLE_PERMISSIONS.VIEWER.filter((key) => key.startsWith('analytics.')), [])
  assert.deepEqual(ROLE_PERMISSIONS.SALES.filter((key) => key.startsWith('analytics.')).sort(), [
    'analytics.crm.read',
    'analytics.dashboard.read',
  ])
  const client = await q<{ role: string }>(
    `SELECT r.key AS role FROM client_role_permissions rp
     JOIN client_roles r ON r.id = rp.role_id JOIN client_permissions p ON p.id = rp.permission_id
     WHERE p.key = 'portal.analytics.read' ORDER BY r.key`,
  )
  assert.deepEqual(
    client.rows.map((row) => row.role),
    ['CLIENT_ADMIN', 'CLIENT_MEMBER', 'CLIENT_VIEWER'],
  )
  const leaked = await q(`SELECT 1 FROM client_permissions WHERE key LIKE 'analytics.%' UNION ALL SELECT 1 FROM permissions WHERE key = 'portal.analytics.read'`)
  assert.equal(leaked.rowCount, 0)
})

test('client metrics: Alpha client sees only Alpha, with P12 visibility and no staff metrics', async () => {
  const response = await clientGet(clientAlpha, `?${MARCH}`)
  assert.equal(response.status, 200, JSON.stringify(response.body))
  const data = dataOf(response)
  assert.deepEqual(data, {
    range: { preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-31', days: 31, bucket: 'day', asOf: data.range.asOf, timezone: 'UTC' },
    organization: { name: 'Alpha Analytics' },
    projects: {
      total: 4,
      byStatus: { PLANNED: 1, ACTIVE: 1, ON_HOLD: 0, COMPLETED: 1, CANCELLED: 1 },
      milestones: {
        total: 6,
        byStatus: { PLANNED: 2, ACTIVE: 1, COMPLETED: 2, CANCELLED: 1 },
        overdue: 1,
        completion: { numerator: 2, denominator: 5, percent: 40 },
        completedInPeriod: 1,
      },
    },
    support: {
      open: 3,
      byStatus: { NEW: 1, OPEN: 1, PENDING: 1, RESOLVED: 2, CLOSED: 1 },
      createdInPeriod: 4,
      resolvedInPeriod: 2,
    },
    // DRAFT proposals, contracts, and invoices are never visible to clients.
    proposals: { byStatus: { SENT: 1, VIEWED: 0, ACCEPTED: 2, REJECTED: 1, EXPIRED: 0, CANCELLED: 0 }, receivedInPeriod: 3 },
    contracts: {
      byStatus: { PENDING_SIGNATURE: 0, ACTIVE: 1, EXPIRED: 1, TERMINATED: 0, CANCELLED: 0 },
      active: 1,
    },
    invoices: {
      byStatus: { ISSUED: 0, PARTIALLY_PAID: 2, PAID: 1, OVERDUE: 1, VOID: 1, CANCELLED: 0 },
      outstanding: [
        { currency: 'EUR', amount: '99.80', count: 1 },
        { currency: 'USD', amount: '540.25', count: 2 },
      ],
      issuedInPeriod: 4,
    },
    payments: {
      receivedInPeriod: [
        { currency: 'EUR', amount: '0.30', count: 2 },
        { currency: 'USD', amount: '1200.10', count: 2 },
      ],
    },
  })
  const text = JSON.stringify(response.body)
  for (const internal of ['leads', 'pipeline', 'resolution', 'averageSeconds', 'refunded', 'Unassigned', 'Beta', '777.77', 'scope']) {
    assert.equal(text.includes(internal), false, internal)
  }
  assertNoLeak(response.body, 'client')
})

test('client metrics: Beta client sees only Beta; forged organizationId is rejected', async () => {
  const beta = dataOf(await clientGet(clientBeta, `?${MARCH}`))
  assert.equal(beta.organization.name, 'Beta Analytics')
  assert.equal(beta.projects.total, 1)
  assert.deepEqual(beta.projects.milestones.completion, { numerator: 0, denominator: 1, percent: 0 })
  assert.equal(beta.projects.milestones.overdue, 1)
  assert.equal(beta.support.open, 1)
  assert.equal(beta.proposals.receivedInPeriod, 1)
  assert.deepEqual(beta.invoices.outstanding, [{ currency: 'USD', amount: '777.77', count: 1 }])
  assert.deepEqual(beta.payments.receivedInPeriod, [])
  assert.equal(JSON.stringify(beta).includes('Alpha'), false)

  for (const forged of [`organizationId=${alpha.id}`, `clientUserId=${clientAlpha.id}`, 'organizationId=unassigned']) {
    assert.equal((await clientGet(clientBeta, `?${forged}`)).status, 400, forged)
  }
  const viewer = await clientGet(clientAlphaViewer, `?${MARCH}`)
  assert.equal(viewer.status, 200)
  assert.equal(dataOf(viewer).organization.name, 'Alpha Analytics')
})

test('client and staff sessions cannot cross analytics APIs', async () => {
  for (const path of ['dashboard', 'crm', 'commercial', 'reports/crm/export.csv']) {
    assert.equal((await staffGet(clientAlpha, path)).status, 401, `client -> staff ${path}`)
  }
  assert.equal((await clientGet(managerA)).status, 401, 'staff -> client')
  assert.equal((await clientGet({ id: '', cookie: '' })).status, 401, 'anonymous client')
  assert.equal((await staffGet({ id: '', cookie: '' }, 'dashboard')).status, 401, 'anonymous staff')
  const both = `${managerA.cookie}; ${clientAlpha.cookie}`
  const staffView = dataOf(await api(both, 'GET', `/staff/analytics/support?${MARCH}`))
  assert.equal(staffView.tickets.current.total, 6)
  const clientView = dataOf(await api(both, 'GET', `/client/analytics/summary?${MARCH}`))
  assert.equal(clientView.organization.name, 'Alpha Analytics')
  assert.equal('crm' in clientView, false)
})

test('disabled users are rejected on both APIs', async () => {
  assert.equal((await staffGet(disabledManagerA, 'dashboard')).status, 401)
  assert.equal((await clientGet(clientDisabled)).status, 401)
})

test('IDOR: unknown reports and report keys cannot be used to probe', async () => {
  for (const key of ['users', 'audit', '..%2Fcrm', 'CRM', '__proto__']) {
    assert.equal((await staffGet(managerA, `reports/${key}?${MARCH}`)).status, 404, key)
  }
  assert.equal((await api(managerA.cookie, 'POST', '/staff/analytics/dashboard', {})).status, 404)
  assert.equal((await api(clientAlpha.cookie, 'POST', '/client/analytics/summary', {})).status, 404)
})

// ---------------------------------------------------------------------------------------------
// Reports and CSV export
// ---------------------------------------------------------------------------------------------

test('JSON reports expose declared columns only, with meta row counts', async () => {
  const response = await staffGet(managerA, `reports/support?${MARCH}`)
  assert.equal(response.status, 200)
  const data = dataOf(response)
  assert.deepEqual(response.body.meta, { schemaVersion: 1, rowCount: 1, truncated: false })
  assert.deepEqual(data.report, {
    key: 'support',
    title: 'Support report',
    columns: [
      { key: 'organization', label: 'Organization', type: 'text' },
      { key: 'createdInPeriod', label: 'Tickets created in period', type: 'count' },
      { key: 'resolvedInPeriod', label: 'Tickets resolved in period', type: 'count' },
      { key: 'open', label: 'Open tickets', type: 'count' },
      { key: 'pending', label: 'Pending client', type: 'count' },
      { key: 'averageResolutionSeconds', label: 'Average resolution (seconds)', type: 'seconds' },
    ],
    rows: [{ organization: 'Alpha Analytics', createdInPeriod: 4, resolvedInPeriod: 2, open: 3, pending: 1, averageResolutionSeconds: 46800 }],
  })
  assert.equal('slug' in data.report.rows[0], false, 'undeclared fields are dropped')
})

test('CSV export: exact content, safe headers, one audit event, no identifiers', async () => {
  const before = await q<{ count: string }>(`SELECT count(*)::text AS count FROM security_audit_events WHERE action = 'ANALYTICS_REPORT_EXPORTED'`)
  const response = await binary(ctx.app, { path: `/api/v1/staff/analytics/reports/crm/export.csv?${MARCH}`, cookie: managerA.cookie })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'text/csv; charset=utf-8')
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="sst-crm-report-2025-03-01-to-2025-03-31.csv"')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(
    response.text,
    '"Organization","Total leads","Open leads","Leads created in period","Created in period, now won","Created in period, now lost"\r\n' +
      '"Alpha Analytics",6,3,4,1,1\r\n' +
      '"Unassigned intake",2,2,1,0,0\r\n',
  )
  assert.doesNotMatch(response.text, UUID)

  const commercial = await binary(ctx.app, {
    path: `/api/v1/staff/analytics/reports/commercial/export.csv?${MARCH}`,
    cookie: managerA.cookie,
  })
  assert.equal(
    commercial.text,
    '"Organization","Currency","Invoices issued in period","Invoiced in period","Payments received in period","Payments refunded in period","Outstanding now","Overdue now"\r\n' +
      '"Alpha Analytics","EUR",1,100.10,0.30,0.00,99.80,0.00\r\n' +
      '"Alpha Analytics","USD",3,1500.10,1200.10,50.00,540.25,240.25\r\n',
  )

  const events = await q<{ action: string; resource_id: string; organization_id: string | null; actor_id: string; metadata: Body }>(
    `SELECT action, resource_id, organization_id, actor_id, metadata FROM security_audit_events
     WHERE action = 'ANALYTICS_REPORT_EXPORTED' ORDER BY occurred_at, id`,
  )
  assert.equal(events.rows.length, Number(before.rows[0].count) + 2)
  const crmEvent = events.rows.at(-2)
  assert.ok(crmEvent)
  assert.equal(crmEvent.resource_id, 'crm')
  assert.equal(crmEvent.organization_id, null)
  assert.equal(crmEvent.actor_id, managerA.id)
  assert.deepEqual(crmEvent.metadata, {
    report: 'crm',
    format: 'csv',
    preset: 'CUSTOM',
    from: '2025-03-01',
    to: '2025-03-31',
    timezone: 'UTC',
    scope: 'ALL',
    rows: 2,
    truncated: false,
  })
})

test('unauthorized export writes nothing and returns no data', async () => {
  const count = async () =>
    (await q<{ count: string }>(`SELECT count(*)::text AS count FROM security_audit_events WHERE action = 'ANALYTICS_REPORT_EXPORTED'`))
      .rows[0].count
  const before = await count()
  for (const [actor, key] of [
    [viewerA, 'crm'],
    [agentA, 'crm'],
    [salesA, 'commercial'],
    [salesA, 'support'],
  ] as const) {
    const response = await binary(ctx.app, { path: `/api/v1/staff/analytics/reports/${key}/export.csv?${MARCH}`, cookie: actor.cookie })
    assert.equal(response.status, 403, key)
    assert.equal(response.text.includes('Alpha'), false)
  }
  const forged = await binary(ctx.app, {
    path: `/api/v1/staff/analytics/reports/crm/export.csv?${MARCH}&organizationId=${beta.id}`,
    cookie: managerA.cookie,
  })
  assert.equal(forged.status, 400)
  const clientAttempt = await binary(ctx.app, { path: `/api/v1/staff/analytics/reports/crm/export.csv`, cookie: clientAlpha.cookie })
  assert.equal(clientAttempt.status, 401)
  assert.equal(await count(), before)
})

test('CSV escaping and formula-injection protection', async () => {
  assert.equal(csvText('Plain'), '"Plain"')
  assert.equal(csvText('Say "hi", then leave'), '"Say ""hi"", then leave"')
  assert.equal(csvText('line\nbreak'), '"line\nbreak"')
  for (const dangerous of ['=SUM(A1:A2)', '+1+1', '-2+3', '@cmd', '\tTAB', '\rCR']) {
    assert.equal(csvText(dangerous).startsWith(`"'`), true, JSON.stringify(dangerous))
  }
  assert.equal(csvText('=HYPERLINK("http://evil")'), `"'=HYPERLINK(""http://evil"")"`)
  assert.equal(csvCell(12, 'count'), '12')
  assert.equal(csvCell(-1, 'count'), '')
  assert.equal(csvCell(1.5, 'count'), '')
  assert.equal(csvCell('=1+1', 'count'), '')
  assert.equal(csvCell('1500.10', 'money'), '1500.10')
  assert.equal(csvCell('=1500.10', 'money'), '')
  assert.equal(csvCell('1e3', 'money'), '')
  assert.equal(csvCell(null, 'seconds'), '')
  const columns: ReportColumn[] = [
    { key: 'organization', label: '=Label', type: 'text' },
    { key: 'n', label: 'Count', type: 'count' },
  ]
  assert.equal(toCsv(columns, [{ organization: '@Evil, Inc.', n: 3 }]), `"'=Label","Count"\r\n"'@Evil, Inc.",3\r\n`)

  const evil = await createOrg('=HYPERLINK("http://evil.example","x")', 'evil-formula')
  const evilManager = await staff('an-evil-manager@example.com', 'MANAGER', [evil.id])
  const response = await binary(ctx.app, {
    path: `/api/v1/staff/analytics/reports/organizations/export.csv?${MARCH}`,
    cookie: evilManager.cookie,
  })
  assert.equal(response.status, 200)
  const [, row] = response.text.split('\r\n')
  assert.equal(row.startsWith(`"'=HYPERLINK(""http://evil.example"",""x"")",`), true, row)
})

test('report rows are bounded and truncation is reported', () => {
  const rows = Array.from({ length: MAX_REPORT_ROWS + 3 }, (_, index) => ({ organization: `Org ${index}`, n: index, extra: 'x' }))
  const report = bounded('projects', 'Test', [{ key: 'organization', label: 'Organization', type: 'text' }], rows)
  assert.equal(report.rows.length, MAX_REPORT_ROWS)
  assert.equal(report.truncated, true)
  assert.deepEqual(report.rows[0], { organization: 'Org 0' })
  const small = bounded('projects', 'Test', [{ key: 'organization', label: 'Organization', type: 'text' }], rows.slice(0, 2))
  assert.equal(small.truncated, false)
})

// ---------------------------------------------------------------------------------------------
// Read-only guarantee and disabled organizations (these change fixtures, so they run last)
// ---------------------------------------------------------------------------------------------

test('analytics reads change no business rows and write no audit events or notifications', async () => {
  const snapshot = async () =>
    (
      await q(
        `SELECT (SELECT count(*) FROM security_audit_events) AS audit,
                (SELECT count(*) FROM notifications) AS notifications,
                ${['leads', 'companies', 'contacts', 'projects', 'project_milestones', 'support_tickets', 'proposals', 'contracts', 'invoices', 'payments', 'organizations', 'staff_users', 'client_users']
                  .map((table) => `(SELECT count(*)::text || ':' || coalesce(max(updated_at)::text, '') FROM ${table}) AS ${table}`)
                  .join(',\n')},
                (SELECT count(*) FROM activities) AS activities,
                (SELECT count(*) FROM support_ticket_messages) AS messages`,
      )
    ).rows[0]
  const before = await snapshot()
  for (const path of ['dashboard', 'crm', 'projects', 'support', 'commercial', 'reports/organizations', 'reports/commercial']) {
    assert.equal((await staffGet(managerA, `${path}?${MARCH}`)).status, 200, path)
  }
  assert.equal((await clientGet(clientAlpha, `?${MARCH}`)).status, 200)
  assert.deepEqual(await snapshot(), before)
})

test('disabled organizations drop out of staff scope and block client analytics', async () => {
  const beforeDisable = dataOf(await staffGet(managerD, `support?${MARCH}`))
  assert.equal(beforeDisable.tickets.current.total, 1)
  assert.equal((await clientGet(clientDelta, `?${MARCH}`)).status, 200)

  await q(`UPDATE organizations SET status = 'DISABLED' WHERE id = $1`, [delta.id])
  const after = dataOf(await staffGet(managerD, `support?${MARCH}`))
  assert.equal(after.tickets.current.total, 0)
  assert.deepEqual(after.byOrganization, [])
  assert.equal((await staffGet(managerD, `support?organizationId=${delta.id}`)).status, 400)
  const clientAfter = await clientGet(clientDelta, `?${MARCH}`)
  assert.ok([401, 403].includes(clientAfter.status), String(clientAfter.status))
})
