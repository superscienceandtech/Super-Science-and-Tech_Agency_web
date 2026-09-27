import assert from 'node:assert/strict'
import type { Express } from 'express'
import type { RoleKey } from '../src/auth/roles.ts'
import type { ClientRoleKey } from '../src/client/roles.ts'
import { loadConfig } from '../src/config/env.ts'
import type { Pool } from '../src/db/pool.ts'
import {
  TEST_CLIENT_COOKIE_NAME,
  TEST_CLIENT_PASSWORD,
  TEST_SESSION_SECRET,
  TEST_STAFF_PASSWORD,
  cookieFrom,
  createClientWithMembership,
  createStaffWithRole,
  json,
  testDatabaseUrl,
  type JsonResponse,
} from './helpers.ts'

export type Body = Record<string, unknown>
export type Actor = { id: string; cookie: string }

export const env = loadConfig({
  NODE_ENV: 'test',
  DATABASE_URL: testDatabaseUrl,
  CORS_ORIGIN: 'http://127.0.0.1:5173',
  AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
  AUTH_COOKIE_SECURE: 'false',
})

export const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

export function supportHarness(ctx: { app: Express; pool: Pool }) {
  const api = (cookie: string, method: string, path: string, body?: unknown): Promise<JsonResponse> =>
    json(ctx.app, { method, path: `/api/v1${path}`, body, cookie })

  async function createOrg(name: string, slug: string) {
    const response = await json(ctx.app, { method: 'POST', path: '/api/v1/organizations', body: { name, slug } })
    assert.equal(response.status, 201)
    return response.body.data as { id: string; name: string }
  }

  async function loginStaff(email: string) {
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

  async function staff(email: string, role: RoleKey, organizationIds: string[]): Promise<Actor> {
    const user = await createStaffWithRole(ctx.pool, env, { email, password: TEST_STAFF_PASSWORD, displayName: email, role })
    for (const organizationId of organizationIds) {
      const assigned = await json(ctx.app, {
        method: 'POST',
        path: `/api/v1/staff/users/${user.id}/organizations`,
        body: { organizationId },
      })
      assert.equal(assigned.status, 204)
    }
    return { id: user.id, cookie: await loginStaff(email) }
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

  async function client(email: string, name: string, organizationId: string, role: ClientRoleKey): Promise<Actor> {
    const user = await createClientWithMembership(ctx.pool, env, {
      email,
      password: TEST_CLIENT_PASSWORD,
      name,
      organizationId,
      role,
    })
    return { id: user.id, cookie: await loginClient(email) }
  }

  async function clientTicket(actor: Actor, overrides: Body = {}) {
    const response = await api(actor.cookie, 'POST', '/client/support/tickets', {
      subject: 'Dashboard export fails',
      category: 'TECHNICAL',
      message: 'The CSV export returns an empty file.',
      ...overrides,
    })
    assert.equal(response.status, 201, JSON.stringify(response.body))
    return response.body.data as Body & { number: string; status: string }
  }

  /** Staff-side id of a ticket, looked up through the staff API so scope is exercised too. */
  async function staffTicketId(actor: Actor, ticketNumber: string) {
    const response = await api(actor.cookie, 'GET', `/staff/support/tickets?q=${ticketNumber}`)
    assert.equal(response.status, 200)
    const row = (response.body.data as Array<Body & { id: string; ticketNumber: string }>).find(
      (ticket) => ticket.ticketNumber === ticketNumber,
    )
    assert.ok(row, `staff cannot see ${ticketNumber}`)
    return row.id
  }

  return { api, createOrg, staff, client, loginClient, loginStaff, clientTicket, staffTicketId }
}
