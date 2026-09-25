import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { loadConfig } from '../config/env.ts'
import { createPool } from '../db/pool.ts'
import { migrate } from '../db/migrate.ts'
import { getOrganizationBySlug } from '../repositories/organizationRepository.ts'
import { createStorageProvider } from '../storage/factory.ts'
import { parseOrThrow } from '../validation/parse.ts'
import { ingestAgencyDocument } from './documentIngest.ts'
import { storeDocumentInputSchema } from './validation.ts'

function arg(name: string) {
  const index = process.argv.indexOf(`--${name}`)
  if (index < 0 || !process.argv[index + 1]) return undefined
  return process.argv[index + 1]
}

const env = loadConfig()
const organizationSlug = arg('organization-slug')
let organizationId = arg('organization-id') ?? arg('organizationId')
const filePath = arg('file')

const pool = createPool(env.DATABASE_URL)
const storage = createStorageProvider(env)
try {
  await migrate(pool)
  if (!organizationId && organizationSlug) {
    organizationId = (await getOrganizationBySlug(pool, organizationSlug))?.id
  }
  if (!filePath) throw new Error('Missing --file path.')
  const info = await stat(filePath)
  if (!info.isFile()) throw new Error('The --file path is not a file.')
  if (info.size > env.STORAGE_MAX_BYTES) throw new Error('The file exceeds STORAGE_MAX_BYTES.')
  const body = await readFile(filePath)
  const input = parseOrThrow(storeDocumentInputSchema, {
    organizationId,
    projectId: arg('project-id') ?? arg('projectId'),
    name: arg('name') ?? basename(filePath),
    description: arg('description'),
    visibility: arg('visibility'),
    filename: basename(filePath),
  })
  const document = await ingestAgencyDocument(pool, storage, {
    ...input,
    body,
    maxBytes: env.STORAGE_MAX_BYTES,
  })
  process.stdout.write(`Stored document ${document.id} for organization ${document.organizationId}.\n`)
} finally {
  await pool.end()
}
