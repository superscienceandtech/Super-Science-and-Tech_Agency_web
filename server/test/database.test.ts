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
    'organizations',
    'staff_user_organizations',
    'client_users',
    'client_sessions',
    'client_roles',
    'client_permissions',
    'client_role_permissions',
    'client_user_organizations',
    'projects',
    'project_milestones',
    'client_documents',
    'client_conversations',
    'client_messages',
    'commercial_accounts',
    'commercial_number_sequences',
    'proposals',
    'proposal_items',
    'contracts',
    'invoices',
    'invoice_items',
    'payments',
    'support_tickets',
    'support_ticket_messages',
    'notifications',
    'client_notification_preferences',
    'staff_notification_preferences',
  ]) {
    assert.ok(names.includes(table), `missing table ${table}`)
  }

  const indexes = await ctx.pool.query<{ indexname: string }>(
    `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
  )
  const indexNames = indexes.rows.map((row) => row.indexname)
  assert.ok(indexNames.includes('leads_status_idx'))
  assert.ok(indexNames.includes('contacts_email_org_key'))
  assert.ok(indexNames.includes('contacts_email_unassigned_key'))
  assert.ok(indexNames.includes('companies_organization_id_idx'))
  assert.ok(indexNames.includes('contacts_organization_id_idx'))
  assert.ok(indexNames.includes('leads_organization_id_idx'))
  assert.ok(indexNames.includes('staff_user_organizations_organization_id_idx'))
  assert.ok(indexNames.includes('staff_users_email_key'))
  assert.ok(indexNames.includes('staff_sessions_token_hash_key'))
  assert.ok(indexNames.includes('roles_key_key'))
  assert.ok(indexNames.includes('permissions_key_key'))
  assert.ok(indexNames.includes('client_users_email_key'))
  assert.ok(indexNames.includes('client_sessions_token_hash_key'))
  assert.ok(indexNames.includes('client_roles_key_key'))
  assert.ok(indexNames.includes('client_permissions_key_key'))
  assert.ok(indexNames.includes('projects_organization_slug_key'))
  assert.ok(indexNames.includes('projects_organization_id_updated_at_idx'))
  assert.ok(indexNames.includes('client_documents_visibility_idx'))
  assert.ok(indexNames.includes('client_documents_storage_key_key'))
  assert.ok(indexNames.includes('client_messages_conversation_id_created_at_idx'))
})

test('RBAC seed is deterministic and unique', async () => {
  const roles = await ctx.pool.query<{ key: string }>('SELECT key FROM roles ORDER BY key')
  assert.deepEqual(
    roles.rows.map((row) => row.key),
    ['ADMIN', 'MANAGER', 'SALES', 'STAFF', 'VIEWER'],
  )
  const permissions = await ctx.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM permissions')
  assert.equal(permissions.rows[0].count, '33')
  const clientRoles = await ctx.pool.query<{ key: string }>('SELECT key FROM client_roles ORDER BY key')
  assert.deepEqual(
    clientRoles.rows.map((row) => row.key),
    ['CLIENT_ADMIN', 'CLIENT_MEMBER', 'CLIENT_VIEWER'],
  )
  const clientPermissions = await ctx.pool.query<{ count: string }>(
    'SELECT count(*)::text AS count FROM client_permissions',
  )
  assert.equal(clientPermissions.rows[0].count, '16')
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

test('organization slug and membership uniqueness are enforced', async () => {
  const organization = await ctx.pool.query<{ id: string }>(
    `INSERT INTO organizations (name, slug, status) VALUES ('Unique Org', 'unique-org', 'ACTIVE') RETURNING id`,
  )
  await assert.rejects(
    () => ctx.pool.query(`INSERT INTO organizations (name, slug, status) VALUES ('Other', 'unique-org', 'ACTIVE')`),
    /organizations_slug_key|unique/i,
  )
  const user = await ctx.pool.query<{ id: string }>(
    `INSERT INTO staff_users (email, password_hash, display_name, status)
     VALUES ('org-member@example.com', '$argon2id$v=19$m=4096,t=1,p=1$not-a-real-hash', 'Member', 'ACTIVE')
     RETURNING id`,
  )
  await ctx.pool.query(
    `INSERT INTO staff_user_organizations (staff_user_id, organization_id) VALUES ($1, $2)`,
    [user.rows[0].id, organization.rows[0].id],
  )
  await assert.rejects(
    () =>
      ctx.pool.query(`INSERT INTO staff_user_organizations (staff_user_id, organization_id) VALUES ($1, $2)`, [
        user.rows[0].id,
        organization.rows[0].id,
      ]),
    /staff_user_organizations_pkey|unique/i,
  )
})

test('004-007 preserve existing CRM and portal rows without inventing storage data', async () => {
  const { readFileSync } = await import('node:fs')
  const { resolve } = await import('node:path')
  const dir = resolve(import.meta.dirname, '../../database/migrations')
  await ctx.pool.query(`
    DROP SCHEMA public CASCADE;
    CREATE SCHEMA public;
    GRANT ALL ON SCHEMA public TO CURRENT_USER;
    GRANT ALL ON SCHEMA public TO public;
  `)
  for (const file of ['001_init.sql', '002_staff_auth.sql', '003_staff_rbac.sql']) {
    await ctx.pool.query(readFileSync(resolve(dir, file), 'utf8'))
  }
  const company = await ctx.pool.query<{ id: string }>(`INSERT INTO companies (name) VALUES ('Legacy Co') RETURNING id`)
  const contact = await ctx.pool.query<{ id: string }>(
    `INSERT INTO contacts (first_name, last_name, email, company_id)
     VALUES ('Legacy', 'Person', 'legacy@example.com', $1) RETURNING id`,
    [company.rows[0].id],
  )
  const lead = await ctx.pool.query<{ id: string }>(
    `INSERT INTO leads (status, source, name, email, summary, company_id, contact_id)
     VALUES ('NEW', 'website', 'Legacy Person', 'legacy@example.com', 'Existing intake', $1, $2)
     RETURNING id`,
    [company.rows[0].id, contact.rows[0].id],
  )
  const staffBefore = await ctx.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM staff_users')
  await ctx.pool.query(readFileSync(resolve(dir, '004_crm_ownership.sql'), 'utf8'))
  await ctx.pool.query(readFileSync(resolve(dir, '005_client_identity.sql'), 'utf8'))
  await ctx.pool.query(readFileSync(resolve(dir, '006_client_portal_resources.sql'), 'utf8'))
  const organization = await ctx.pool.query<{ id: string }>(
    `INSERT INTO organizations (name, slug, status) VALUES ('Portal Preserve', 'portal-preserve', 'ACTIVE') RETURNING id`,
  )
  const project = await ctx.pool.query<{ id: string }>(
    `INSERT INTO projects (organization_id, name, slug, description, status)
     VALUES ($1, 'Preserved', 'preserved', '', 'PLANNED') RETURNING id`,
    [organization.rows[0].id],
  )
  const document = await ctx.pool.query<{ id: string }>(
    `INSERT INTO client_documents (organization_id, project_id, name, visibility, status)
     VALUES ($1, $2, 'Preserved brief', 'INTERNAL', 'AVAILABLE') RETURNING id`,
    [organization.rows[0].id, project.rows[0].id],
  )
  await ctx.pool.query(readFileSync(resolve(dir, '007_document_storage.sql'), 'utf8'))
  const staffAfter = await ctx.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM staff_users')
  assert.equal(staffAfter.rows[0].count, staffBefore.rows[0].count)
  const clients = await ctx.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM client_users')
  assert.equal(clients.rows[0].count, '0')
  const projects = await ctx.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM projects')
  assert.equal(projects.rows[0].count, '1')
  const preserved = await ctx.pool.query<{ content_sha256: string | null }>(
    `SELECT content_sha256 FROM client_documents WHERE id = $1`,
    [document.rows[0].id],
  )
  assert.equal(preserved.rows[0].content_sha256, null)
  const rows = await ctx.pool.query<{ organization_id: string | null }>(
    `SELECT organization_id FROM companies WHERE id = $1
     UNION ALL SELECT organization_id FROM contacts WHERE id = $2
     UNION ALL SELECT organization_id FROM leads WHERE id = $3`,
    [company.rows[0].id, contact.rows[0].id, lead.rows[0].id],
  )
  assert.equal(rows.rows.length, 3)
  for (const row of rows.rows) assert.equal(row.organization_id, null)
  const organizations = await ctx.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM organizations')
  assert.equal(organizations.rows[0].count, '1')
  const conversations = await ctx.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM client_conversations')
  assert.equal(conversations.rows[0].count, '0')
})
