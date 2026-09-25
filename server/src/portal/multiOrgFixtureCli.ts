import { loadConfig } from '../config/env.ts'
import { createPool } from '../db/pool.ts'
import { migrate } from '../db/migrate.ts'
import { assignClientOrganization, createClientUser } from '../client/clientAuthService.ts'
import { findClientUserByEmail } from '../client/clientUserRepository.ts'
import { getOrganizationBySlug, insertOrganization } from '../repositories/organizationRepository.ts'
import { createStorageProvider } from '../storage/factory.ts'
import { insertConversation } from './conversationRepository.ts'
import { ingestAgencyDocument } from './documentIngest.ts'
import { getProjectBySlug, insertMilestone, insertProject, listMilestonesForProject } from './projectRepository.ts'

const PASSWORD = 'test-client-passphrase'
const EMAIL = 'qa-multi-org@example.test'

async function ensureOrg(pool: ReturnType<typeof createPool>, slug: string, name: string) {
  return (await getOrganizationBySlug(pool, slug)) ?? (await insertOrganization(pool, { name, slug, status: 'ACTIVE' }))
}

const env = loadConfig()
const pool = createPool(env.DATABASE_URL)
const storage = createStorageProvider(env)

try {
  await migrate(pool)
  const alpha = await ensureOrg(pool, 'qa-alpha', 'QA Alpha')
  const beta = await ensureOrg(pool, 'qa-beta', 'QA Beta')
  let user = await findClientUserByEmail(pool, EMAIL)
  if (!user) {
    user = await createClientUser(pool, env, {
      email: EMAIL,
      password: PASSWORD,
      name: 'QA Multi Org',
      organizationId: alpha.id,
      roleKey: 'CLIENT_MEMBER',
    })
  }
  try {
    await assignClientOrganization(pool, { clientUserId: user.id, organizationId: beta.id, roleKey: 'CLIENT_MEMBER' })
  } catch {
    // Membership already exists.
  }

  let alphaProject = await getProjectBySlug(pool, alpha.id, 'alpha-build')
  if (!alphaProject) {
    alphaProject = await insertProject(pool, {
      organizationId: alpha.id,
      name: 'Alpha Build',
      slug: 'alpha-build',
      description: 'Fixture project for QA Alpha.',
      status: 'ACTIVE',
    })
  }
  if ((await listMilestonesForProject(pool, alphaProject.id)).length === 0) {
    await insertMilestone(pool, {
      projectId: alphaProject.id,
      title: 'Discovery',
      description: 'Planned discovery milestone.',
      status: 'PLANNED',
      position: 1,
      dueAt: '2026-10-15T00:00:00.000Z',
    })
    await insertMilestone(pool, {
      projectId: alphaProject.id,
      title: 'Build',
      description: 'Active build milestone.',
      status: 'ACTIVE',
      position: 2,
      dueAt: '2026-11-01T00:00:00.000Z',
    })
    await insertMilestone(pool, {
      projectId: alphaProject.id,
      title: 'Review',
      description: 'Completed review milestone.',
      status: 'COMPLETED',
      position: 3,
      completedAt: '2026-09-01T00:00:00.000Z',
    })
    await insertMilestone(pool, {
      projectId: alphaProject.id,
      title: 'Retired spike',
      description: 'Cancelled spike.',
      status: 'CANCELLED',
      position: 4,
    })
  }

  let betaProject = await getProjectBySlug(pool, beta.id, 'beta-scope')
  if (!betaProject) {
    betaProject = await insertProject(pool, {
      organizationId: beta.id,
      name: 'Beta Scope',
      slug: 'beta-scope',
      description: 'Fixture project for QA Beta with no milestones.',
      status: 'PLANNED',
    })
  }

  const pdf = Buffer.from('%PDF-1.4\nfixture\n')
  const alphaDocs = await pool.query('SELECT 1 FROM client_documents WHERE organization_id = $1 AND name = $2', [
    alpha.id,
    'Alpha fixture brief',
  ])
  if (alphaDocs.rowCount === 0) {
    await ingestAgencyDocument(pool, storage, {
      organizationId: alpha.id,
      projectId: alphaProject.id,
      name: 'Alpha fixture brief',
      filename: 'alpha-brief.pdf',
      body: pdf,
      declaredMimeType: 'application/pdf',
      visibility: 'CLIENT',
      maxBytes: env.STORAGE_MAX_BYTES,
    })
  }
  const betaDocs = await pool.query('SELECT 1 FROM client_documents WHERE organization_id = $1 AND name = $2', [
    beta.id,
    'Beta fixture note',
  ])
  if (betaDocs.rowCount === 0) {
    await ingestAgencyDocument(pool, storage, {
      organizationId: beta.id,
      projectId: betaProject.id,
      name: 'Beta fixture note',
      filename: 'beta-note.txt',
      body: Buffer.from('beta fixture'),
      declaredMimeType: 'text/plain',
      visibility: 'CLIENT',
      maxBytes: env.STORAGE_MAX_BYTES,
    })
  }

  const alphaTalk = await pool.query('SELECT 1 FROM client_conversations WHERE organization_id = $1 AND subject = $2', [
    alpha.id,
    'Alpha fixture thread',
  ])
  if (alphaTalk.rowCount === 0) {
    await insertConversation(pool, { organizationId: alpha.id, subject: 'Alpha fixture thread' })
  }
  const betaTalk = await pool.query('SELECT 1 FROM client_conversations WHERE organization_id = $1 AND subject = $2', [
    beta.id,
    'Beta fixture thread',
  ])
  if (betaTalk.rowCount === 0) {
    await insertConversation(pool, { organizationId: beta.id, subject: 'Beta fixture thread' })
  }

  process.stdout.write(
    `Fixture ready for ${EMAIL}. Organizations qa-alpha and qa-beta. Password is the local test client passphrase.\n`,
  )
} finally {
  await pool.end()
}
