import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canReadCommercial, COMMERCIAL_READ_PERMISSIONS, hasPermission } from '../lib/permissions.ts'
import type { StaffPermission, StaffSessionView } from '../types.ts'
import { draftsFromItems, emptyLine, isPositiveAmount, lineItemsPayload } from './lineItems.ts'
import {
  commercialOrganizationFilter,
  CONTRACT_NEXT,
  INVOICE_NEXT,
  IRREVERSIBLE_STATUSES,
  localDateTimeToIso,
  localToday,
  PAYMENT_NEXT,
  PROPOSAL_NEXT,
} from './transitions.ts'

const session = (permissions: StaffPermission[]): StaffSessionView => ({
  id: 's1',
  email: 'staff@example.com',
  displayName: 'Staff',
  status: 'ACTIVE',
  roles: [],
  permissions,
  organizations: [{ id: 'o1', name: 'Org A', slug: 'org-a' }],
})

const line = (overrides: Partial<ReturnType<typeof emptyLine>>) => ({ ...emptyLine(), ...overrides })

test('commercial navigation needs a commercial read permission', () => {
  assert.equal(canReadCommercial(null), false)
  assert.equal(canReadCommercial(session(['crm.leads.read', 'crm.companies.read'])), false)
  for (const permission of COMMERCIAL_READ_PERMISSIONS) {
    assert.equal(canReadCommercial(session([permission])), true, permission)
  }
  const sales = session(['commercial.accounts.read', 'commercial.proposals.read', 'commercial.contracts.read'])
  assert.equal(hasPermission(sales, 'commercial.invoices.read'), false)
  assert.equal(hasPermission(sales, 'commercial.payments.create'), false)
})

test('line item payloads never include totals and keep amounts as strings', () => {
  const result = lineItemsPayload([
    line({ description: '  Discovery ', quantity: '3', unitPrice: '1250.00', discount: '250.00', tax: '100.00' }),
    line({ description: 'Hosting', quantity: '1.5', unitPrice: '0.10' }),
  ])
  assert.deepEqual(result, {
    ok: true,
    items: [
      { description: 'Discovery', quantity: '3', unitPrice: '1250.00', discount: '250.00', tax: '100.00' },
      { description: 'Hosting', quantity: '1.5', unitPrice: '0.10' },
    ],
  })
  if (result.ok) {
    for (const item of result.items) {
      assert.equal('lineTotal' in item, false)
      assert.equal(typeof item.unitPrice, 'string')
    }
  }
})

test('line item payloads reject invalid quantities and amounts with the line number', () => {
  const cases: Array<[Partial<ReturnType<typeof emptyLine>>, RegExp]> = [
    [{ description: '', unitPrice: '1.00' }, /Line 1: enter a description/],
    [{ description: 'Zero', quantity: '0', unitPrice: '1.00' }, /quantity must be greater than zero/],
    [{ description: 'Neg', quantity: '-1', unitPrice: '1.00' }, /quantity/],
    [{ description: 'Five dp', quantity: '1.00001', unitPrice: '1.00' }, /quantity/],
    [{ description: 'Price', unitPrice: '1.005' }, /unit price/],
    [{ description: 'Price', unitPrice: '-3' }, /unit price/],
    [{ description: 'Price', unitPrice: '1e3' }, /unit price/],
    [{ description: 'Discount', unitPrice: '1.00', discount: 'abc' }, /discount/],
    [{ description: 'Tax', unitPrice: '1.00', tax: '-0.01' }, /tax/],
  ]
  for (const [overrides, message] of cases) {
    const result = lineItemsPayload([line(overrides)])
    assert.equal(result.ok, false, JSON.stringify(overrides))
    if (!result.ok) assert.match(result.error, message)
  }
  const second = lineItemsPayload([line({ description: 'Ok', unitPrice: '1.00' }), line({ description: '', unitPrice: '1.00' })])
  assert.equal(second.ok, false)
  if (!second.ok) assert.match(second.error, /^Line 2:/)
  assert.equal(lineItemsPayload(Array.from({ length: 101 }, () => line({ description: 'x', unitPrice: '1' }))).ok, false)
})

test('stored items round-trip into editable drafts', () => {
  const drafts = draftsFromItems([
    { position: 1, description: 'Build', quantity: '1.5000', unitPrice: '10.00', discount: '0.00', tax: '1.50', lineTotal: '16.50' },
  ])
  assert.equal(drafts[0].quantity, '1.5')
  assert.equal(drafts[0].discount, '')
  assert.equal(drafts[0].tax, '1.50')
  assert.notEqual(drafts[0].key, emptyLine().key)
})

test('payment amounts must be positive decimal strings', () => {
  assert.equal(isPositiveAmount('10.00'), true)
  assert.equal(isPositiveAmount('0.01'), true)
  assert.equal(isPositiveAmount('0'), false)
  assert.equal(isPositiveAmount('0.00'), false)
  assert.equal(isPositiveAmount('-5'), false)
  assert.equal(isPositiveAmount('10.001'), false)
})

test('UI transition tables only offer forward moves and treat terminal states as final', () => {
  assert.deepEqual(PROPOSAL_NEXT.DRAFT, ['SENT', 'CANCELLED'])
  assert.deepEqual(PROPOSAL_NEXT.ACCEPTED, [])
  assert.deepEqual(CONTRACT_NEXT.PENDING_SIGNATURE, ['ACTIVE', 'CANCELLED'])
  assert.deepEqual(CONTRACT_NEXT.TERMINATED, [])
  assert.equal((INVOICE_NEXT.DRAFT as readonly string[]).includes('ISSUED'), false, 'issuing has its own action')
  assert.deepEqual(INVOICE_NEXT.PAID, [])
  assert.deepEqual(INVOICE_NEXT.PARTIALLY_PAID, [])
  assert.deepEqual(PAYMENT_NEXT.SUCCEEDED, ['REFUNDED'])
  assert.deepEqual(PAYMENT_NEXT.REFUNDED, [])
  for (const status of ['VOID', 'CANCELLED', 'REFUNDED', 'TERMINATED']) assert.equal(IRREVERSIBLE_STATUSES.has(status), true)
  for (const [status, next] of Object.entries(PROPOSAL_NEXT)) {
    if (next.length === 0) assert.equal(IRREVERSIBLE_STATUSES.has(status), true, `${status} is final and needs confirmation`)
  }
})

test('the CRM unassigned selection never reaches commercial requests', () => {
  assert.equal(commercialOrganizationFilter(''), undefined)
  assert.equal(commercialOrganizationFilter('unassigned'), undefined)
  assert.equal(commercialOrganizationFilter('o1'), 'o1')
})

test('datetime-local values become ISO timestamps or nothing', () => {
  assert.equal(localDateTimeToIso(''), undefined)
  assert.equal(localDateTimeToIso('not a date'), undefined)
  assert.match(localDateTimeToIso('2026-01-02T10:00') ?? '', /^2026-01-0\dT\d{2}:00:00\.000Z$/)
  assert.equal(localToday(new Date(2026, 0, 5, 0, 30)), '2026-01-05', 'uses the local calendar day, not UTC')
})
