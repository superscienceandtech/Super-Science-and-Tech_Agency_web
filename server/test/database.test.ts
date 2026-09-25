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
  for (const table of ['companies', 'contacts', 'leads', 'project_inquiries', 'activities', 'schema_migrations']) {
    assert.ok(names.includes(table), `missing table ${table}`)
  }

  const indexes = await ctx.pool.query<{ indexname: string }>(
    `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
  )
  const indexNames = indexes.rows.map((row) => row.indexname)
  assert.ok(indexNames.includes('leads_status_idx'))
  assert.ok(indexNames.includes('contacts_email_key'))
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
