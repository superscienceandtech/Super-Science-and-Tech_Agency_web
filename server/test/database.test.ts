import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createTestApp } from './helpers.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

test('migrations create the expected tables and constraints', async () => {
  const tables = await ctx.pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
  )
  const names = tables.rows.map((row) => row.tablename)
  for (const table of [
    'companies',
    'contacts',
    'leads',
    'project_inquiries',
    'activities',
    'schema_migrations',
    'staff_users',
    'staff_sessions',
    'roles',
    'permissions',
    'role_permissions',
    'staff_user_roles',
  ]) {
    assert.ok(names.includes(table), `missing table ${table}`)
  }

  const indexes = await ctx.pool.query<{ indexname: string }>(
    `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
  )
  const indexNames = indexes.rows.map((row) => row.indexname)
  assert.ok(indexNames.includes('leads_status_idx'))
  assert.ok(indexNames.includes('contacts_email_key'))
  assert.ok(indexNames.includes('staff_users_email_key'))
  assert.ok(indexNames.includes('staff_sessions_token_hash_key'))
  assert.ok(indexNames.includes('roles_key_key'))
  assert.ok(indexNames.includes('permissions_key_key'))
})

test('RBAC seed is deterministic and unique', async () => {
  const roles = await ctx.pool.query<{ key: string }>('SELECT key FROM roles ORDER BY key')
  assert.deepEqual(
    roles.rows.map((row) => row.key),
    ['ADMIN', 'MANAGER', 'SALES', 'STAFF', 'VIEWER'],
  )
  const permissions = await ctx.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM permissions')
  assert.equal(permissions.rows[0].count, '11')
  await assert.rejects(
    () => ctx.pool.query(`INSERT INTO roles (id, key, name, description) VALUES (gen_random_uuid(), 'ADMIN', 'X', 'Y')`),
    /roles_key_key|unique/i,
  )
})

test('foreign keys reject an activity for a missing lead', async () => {
  await assert.rejects(
    () =>
      ctx.pool.query(
        `INSERT INTO activities (type, lead_id, description) VALUES ('NOTE', $1, 'orphan')`,
        ['11111111-1111-4111-8111-111111111111'],
      ),
    /foreign key|activities_lead_id_fkey/i,
  )
})

test('staff email uniqueness and session timestamps are enforced', async () => {
  const user = await ctx.pool.query<{ id: string; password_hash: string; created_at: Date; updated_at: Date }>(
    `INSERT INTO staff_users (email, password_hash, display_name, status)
     VALUES ('unique-staff@example.com', '$argon2id$v=19$m=4096,t=1,p=1$not-a-real-hash', 'Unique', 'ACTIVE')
     RETURNING id, password_hash, created_at, updated_at`,
  )
  assert.ok(user.rows[0].created_at)
  assert.ok(user.rows[0].updated_at)
  assert.notEqual(user.rows[0].password_hash, 'plaintext')

  await assert.rejects(
    () =>
      ctx.pool.query(
        `INSERT INTO staff_users (email, password_hash, display_name, status)
         VALUES ('unique-staff@example.com', '$argon2id$v=19$m=4096,t=1,p=1$other', 'Other', 'ACTIVE')`,
      ),
    /staff_users_email_key|unique/i,
  )

  const session = await ctx.pool.query<{ expires_at: Date; revoked_at: Date | null }>(
    `INSERT INTO staff_sessions (staff_user_id, token_hash, expires_at)
     VALUES ($1, 'unique-token-hash', now() + interval '12 hours')
     RETURNING expires_at, revoked_at`,
    [user.rows[0].id],
  )
  assert.ok(session.rows[0].expires_at)
  assert.equal(session.rows[0].revoked_at, null)
})

test('lead status constraint rejects an unknown status', async () => {
  await assert.rejects(
    () =>
      ctx.pool.query(
        `INSERT INTO leads (status, source, name, email, summary)
         VALUES ('NOT_A_STATUS', 'website', 'Test', 'constraint@example.com', 'Nope')`,
      ),
    /leads_status_check/,
  )
})
