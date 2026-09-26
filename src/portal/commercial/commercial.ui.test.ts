import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canReadCommercial, canReadInvoices, canReadPayments, canReadProposals, visiblePortalLinks } from '../lib/permissions.ts'
import type { ClientPermission, ClientSessionView } from '../types.ts'
import { fetchClientCommercialSummary, getClientInvoice, isDocumentNumber, listClientInvoices } from './api.ts'
import { commercialTone } from './tone.ts'

const session = (permissions: ClientPermission[]): ClientSessionView => ({
  id: 'u1',
  email: 'client@example.com',
  name: 'Portal User',
  status: 'ACTIVE',
  organizations: [{ id: 'o1', name: 'Org A', slug: 'org-a', status: 'ACTIVE' }],
  activeOrganization: { id: 'o1', name: 'Org A', slug: 'org-a' },
  roles: ['CLIENT_VIEWER'],
  permissions,
})

const VIEWER: ClientPermission[] = ['portal.commercial.read', 'portal.proposals.read', 'portal.contracts.read']
const MEMBER: ClientPermission[] = [...VIEWER, 'portal.invoices.read', 'portal.payments.read']

const LINKS = [
  { to: '/portal', label: 'Dashboard', end: true },
  { to: '/portal/commercial', label: 'Billing overview', permission: 'portal.commercial.read' },
  { to: '/portal/invoices', label: 'Invoices', permission: 'portal.invoices.read' },
  { to: '/portal/payments', label: 'Payments', permission: 'portal.payments.read' },
] as const

test('client viewers see proposals and contracts but not invoices or payments', () => {
  const viewer = session(VIEWER)
  assert.equal(canReadCommercial(viewer), true)
  assert.equal(canReadProposals(viewer), true)
  assert.equal(canReadInvoices(viewer), false)
  assert.equal(canReadPayments(viewer), false)
  assert.deepEqual(
    visiblePortalLinks(viewer, LINKS).map((link) => link.to),
    ['/portal', '/portal/commercial'],
  )
  assert.deepEqual(
    visiblePortalLinks(session(MEMBER), LINKS).map((link) => link.to),
    ['/portal', '/portal/commercial', '/portal/invoices', '/portal/payments'],
  )
  assert.deepEqual(
    visiblePortalLinks(session([]), LINKS).map((link) => link.to),
    ['/portal'],
  )
})

test('client commercial permissions are separate from staff permissions', () => {
  const staffLike = session(['commercial.invoices.read' as ClientPermission])
  assert.equal(canReadInvoices(staffLike), false)
})

test('document numbers are validated per kind before any request', () => {
  assert.equal(isDocumentNumber('INV-000123', 'INV'), true)
  assert.equal(isDocumentNumber('PROP-000001', 'PROP'), true)
  assert.equal(isDocumentNumber('INV-000123', 'PROP'), false)
  assert.equal(isDocumentNumber('INV-12', 'INV'), false)
  assert.equal(isDocumentNumber('9c1e6f0a-0000-4000-8000-000000000000', 'INV'), false)
  assert.equal(isDocumentNumber('INV-000001/../x', 'INV'), false)
})

test('client commercial requests are read-only GETs with credentials and page parameters', async () => {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = []
  const fetchFn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ data: [], meta: { page: 1, limit: 20, total: 0 } }), { status: 200 })
  }) as typeof fetch
  await listClientInvoices(1, fetchFn)
  await listClientInvoices(3, fetchFn)
  await getClientInvoice('INV-000001', fetchFn)
  await fetchClientCommercialSummary(fetchFn)
  assert.deepEqual(
    calls.map((call) => call.url),
    [
      '/api/v1/client/invoices?limit=20',
      '/api/v1/client/invoices?page=3&limit=20',
      '/api/v1/client/invoices/INV-000001',
      '/api/v1/client/commercial/summary',
    ],
  )
  for (const call of calls) {
    assert.equal(call.init?.method, 'GET')
    assert.equal(call.init?.credentials, 'include')
    assert.equal(call.init?.body, undefined)
  }
})

test('status tones highlight problems and completed states', () => {
  assert.equal(commercialTone('OVERDUE'), 'stop')
  assert.equal(commercialTone('PAID'), 'done')
  assert.equal(commercialTone('PARTIALLY_PAID'), 'hold')
  assert.equal(commercialTone('CANCELLED'), 'neutral')
})
