import { loadConfig } from '../config/env.ts'
import { createPool } from '../db/pool.ts'
import { migrate } from '../db/migrate.ts'
import { getOrganizationBySlug } from '../repositories/organizationRepository.ts'
import { parseOrThrow } from '../validation/parse.ts'
import { createProject } from './projectService.ts'
import { createProjectInputSchema } from './validation.ts'

function arg(name: string) {
  const index = process.argv.indexOf(`--${name}`)
  if (index < 0 || !process.argv[index + 1]) return undefined
  return process.argv[index + 1]
}

const env = loadConfig()
const organizationSlug = arg('organization-slug')
let organizationId = arg('organization-id') ?? arg('organizationId')

const pool = createPool(env.DATABASE_URL)
try {
  await migrate(pool)
  if (!organizationId && organizationSlug) {
    organizationId = (await getOrganizationBySlug(pool, organizationSlug))?.id
  }
  const input = parseOrThrow(createProjectInputSchema, {
    organizationId,
    name: arg('name'),
    slug: arg('slug'),
    description: arg('description'),
    status: arg('status'),
  })
  const project = await createProject(pool, input)
  process.stdout.write(`Created project ${project.slug} (${project.id}) in organization ${project.organizationId}.\n`)
} finally {
  await pool.end()
}
