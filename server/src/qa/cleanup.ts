import type { Pool, PoolClient } from '../db/pool.ts'
import { isLoopbackHost } from '../http/loopback.ts'

/**
 * Removes the P13/P14 browser-QA fixtures from a local development database. Only identities and
 * organizations matching these exact patterns are touched; anything else is out of reach by design.
 */
export const FIXTURE_EMAIL = /^p1[34]-[a-z0-9-]+@example\.test$/
export const FIXTURE_ORGANIZATION_SLUG = /^p1[34]-[a-z0-9-]+$/
/** Never removed, even if a future pattern would match them. */
export const PROTECTED_EMAILS: readonly string[] = ['qa-staff@example.com']

const FIXTURE_EMAIL_SQL = '^p1[34]-[a-z0-9-]+@example\\.test$'
const FIXTURE_SLUG_SQL = '^p1[34]-[a-z0-9-]+$'

export class CleanupRefused extends Error {}

/** Refuses production, remote databases, and any run without an explicit mode. */
export function cleanupMode(env: { NODE_ENV: string; DATABASE_URL: string }, args: readonly string[]): 'dry-run' | 'confirm' {
  if (env.NODE_ENV === 'production') throw new CleanupRefused('QA cleanup never runs with NODE_ENV=production.')
  let host: string
  try {
    host = new URL(env.DATABASE_URL).hostname.replace(/^\[|\]$/g, '')
  } catch {
    throw new CleanupRefused('DATABASE_URL is not a valid URL.')
  }
  if (!isLoopbackHost(host)) throw new CleanupRefused('QA cleanup only runs against a database on this machine (loopback host).')
  const unknown = args.filter((arg) => arg !== '--confirm' && arg !== '--dry-run')
  if (unknown.length > 0) throw new CleanupRefused(`Unknown argument: ${unknown.join(' ')}. Use --dry-run or --confirm.`)
  return args.includes('--confirm') ? 'confirm' : 'dry-run'
}

export type CleanupPlan = {
  staffUsers: string[]
  clientUsers: string[]
  tickets: number
  ticketMessages: number
  ticketNotifications: number
  organizations: string[]
  /** Fixture-pattern organizations kept because business records still reference them. */
  keptOrganizations: { slug: string; referencedBy: string[] }[]
}

type Db = Pool | PoolClient

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`
}

/** Tables whose foreign key to organizations would block deletion (RESTRICT / NO ACTION), read from the catalog. */
async function blockingOrganizationReferences(db: Db): Promise<{ table: string; column: string }[]> {
  const result = await db.query<{ table_name: string; column_name: string }>(
    `SELECT c.conrelid::regclass::text AS table_name, a.attname AS column_name
     FROM pg_constraint c
     JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.contype = 'f' AND c.confrelid = 'organizations'::regclass AND c.confdeltype IN ('r', 'a')
     ORDER BY 1, 2`,
  )
  return result.rows.map((row) => ({ table: row.table_name, column: row.column_name }))
}

async function fixtureIds(db: Db, lock: boolean) {
  const suffix = lock ? ' FOR UPDATE' : ''
  const staff = await db.query<{ id: string; email: string }>(
    `SELECT id, email FROM staff_users WHERE email ~ $1 AND NOT (email = ANY($2::text[])) ORDER BY email${suffix}`,
    [FIXTURE_EMAIL_SQL, PROTECTED_EMAILS],
  )
  const clients = await db.query<{ id: string; email: string }>(
    `SELECT id, email FROM client_users WHERE email ~ $1 AND NOT (email = ANY($2::text[])) ORDER BY email${suffix}`,
    [FIXTURE_EMAIL_SQL, PROTECTED_EMAILS],
  )
  // Defence in depth: the JavaScript pattern must agree with the SQL pattern for every row.
  const staffRows = staff.rows.filter((row) => FIXTURE_EMAIL.test(row.email) && !PROTECTED_EMAILS.includes(row.email))
  const clientRows = clients.rows.filter((row) => FIXTURE_EMAIL.test(row.email) && !PROTECTED_EMAILS.includes(row.email))
  return { staffRows, clientRows }
}

async function fixtureTickets(db: Db, staffIds: string[], clientIds: string[]) {
  const result = await db.query<{ id: string }>(
    `SELECT id FROM support_tickets
     WHERE created_by_staff_user_id = ANY($1::uuid[]) OR created_by_client_user_id = ANY($2::uuid[])`,
    [staffIds, clientIds],
  )
  return result.rows.map((row) => row.id)
}

async function build(db: Db, lock: boolean): Promise<{ plan: CleanupPlan; staffIds: string[]; clientIds: string[]; ticketIds: string[]; organizationIds: string[] }> {
  const { staffRows, clientRows } = await fixtureIds(db, lock)
  const staffIds = staffRows.map((row) => row.id)
  const clientIds = clientRows.map((row) => row.id)
  const ticketIds = await fixtureTickets(db, staffIds, clientIds)
  const counts = await db.query<{ messages: number; notifications: number }>(
    `SELECT (SELECT count(*)::int FROM support_ticket_messages WHERE ticket_id = ANY($1::uuid[])) AS messages,
            (SELECT count(*)::int FROM notifications WHERE support_ticket_id = ANY($1::uuid[])) AS notifications`,
    [ticketIds],
  )
  const organizations = await db.query<{ id: string; slug: string }>(
    `SELECT id, slug FROM organizations WHERE slug ~ $1 ORDER BY slug${lock ? ' FOR UPDATE' : ''}`,
    [FIXTURE_SLUG_SQL],
  )
  const references = await blockingOrganizationReferences(db)
  const removable: { id: string; slug: string }[] = []
  const kept: CleanupPlan['keptOrganizations'] = []
  for (const organization of organizations.rows.filter((row) => FIXTURE_ORGANIZATION_SLUG.test(row.slug))) {
    const referencedBy: string[] = []
    for (const reference of references) {
      // Tickets being removed in this run do not keep their organization alive.
      const exclude =
        reference.table === 'support_tickets'
          ? ' AND NOT (id = ANY($2::uuid[]))'
          : reference.table === 'notifications'
            ? ' AND NOT (support_ticket_id IS NOT NULL AND support_ticket_id = ANY($2::uuid[]))'
            : ''
      const used = await db.query<{ used: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM ${quoteIdent(reference.table)} WHERE ${quoteIdent(reference.column)} = $1${exclude}) AS used`,
        exclude ? [organization.id, ticketIds] : [organization.id],
      )
      if (used.rows[0]?.used) referencedBy.push(reference.table)
    }
    if (referencedBy.length === 0) removable.push(organization)
    else kept.push({ slug: organization.slug, referencedBy })
  }
  return {
    plan: {
      staffUsers: staffRows.map((row) => row.email),
      clientUsers: clientRows.map((row) => row.email),
      tickets: ticketIds.length,
      ticketMessages: counts.rows[0]?.messages ?? 0,
      ticketNotifications: counts.rows[0]?.notifications ?? 0,
      organizations: removable.map((row) => row.slug),
      keptOrganizations: kept,
    },
    staffIds,
    clientIds,
    ticketIds,
    organizationIds: removable.map((row) => row.id),
  }
}

export async function planCleanup(db: Db): Promise<CleanupPlan> {
  return (await build(db, false)).plan
}

/**
 * Deletes exactly what the plan lists, in one transaction. Any unexpected foreign-key reference aborts
 * the whole run and nothing is deleted. Audit logs are never touched.
 */
export async function executeCleanup(pool: Pool): Promise<CleanupPlan> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { plan, staffIds, clientIds, ticketIds, organizationIds } = await build(client, true)
    const ids = (values: string[]) => [values]
    await client.query('DELETE FROM notifications WHERE support_ticket_id = ANY($1::uuid[])', ids(ticketIds))
    await client.query('DELETE FROM support_ticket_messages WHERE ticket_id = ANY($1::uuid[])', ids(ticketIds))
    await client.query('DELETE FROM support_tickets WHERE id = ANY($1::uuid[])', ids(ticketIds))
    await client.query('DELETE FROM staff_users WHERE id = ANY($1::uuid[]) AND email ~ $2', [staffIds, FIXTURE_EMAIL_SQL])
    await client.query('DELETE FROM client_users WHERE id = ANY($1::uuid[]) AND email ~ $2', [clientIds, FIXTURE_EMAIL_SQL])
    await client.query('DELETE FROM organizations WHERE id = ANY($1::uuid[]) AND slug ~ $2', [organizationIds, FIXTURE_SLUG_SQL])
    await client.query('COMMIT')
    return plan
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

export function describePlan(plan: CleanupPlan): string {
  const list = (items: string[]) => (items.length ? items.map((item) => `  - ${item}`).join('\n') : '  (none)')
  return [
    `Staff users (${plan.staffUsers.length}):`,
    list(plan.staffUsers),
    `Client users (${plan.clientUsers.length}):`,
    list(plan.clientUsers),
    `Support tickets created by these identities: ${plan.tickets} (${plan.ticketMessages} messages, ${plan.ticketNotifications} notifications)`,
    `Organizations (${plan.organizations.length}):`,
    list(plan.organizations),
    `Fixture organizations kept because records reference them (${plan.keptOrganizations.length}):`,
    list(plan.keptOrganizations.map((row) => `${row.slug} (${row.referencedBy.join(', ')})`)),
  ].join('\n')
}
