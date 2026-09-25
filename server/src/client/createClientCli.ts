import { loadConfig } from '../config/env.ts'
import { createPool } from '../db/pool.ts'
import { migrate } from '../db/migrate.ts'
import { getOrganizationBySlug } from '../repositories/organizationRepository.ts'
import { parseOrThrow } from '../validation/parse.ts'
import { createClientUser } from './clientAuthService.ts'
import { isClientRoleKey } from './roles.ts'
import { createClientUserSchema } from './validation.ts'

function arg(name: string) {
  const index = process.argv.indexOf(`--${name}`)
  if (index < 0 || !process.argv[index + 1]) return undefined
  return process.argv[index + 1]
}

const env = loadConfig()
const organizationSlug = arg('organization-slug')
const organizationIdArg = arg('organization-id') ?? arg('organizationId')
const roleArg = arg('role') ?? 'CLIENT_VIEWER'
if (!isClientRoleKey(roleArg)) {
  throw new Error('Unknown client role. Use CLIENT_ADMIN, CLIENT_MEMBER, or CLIENT_VIEWER.')
}

const pool = createPool(env.DATABASE_URL)
try {
  await migrate(pool)
  let organizationId = organizationIdArg
  if (!organizationId && organizationSlug) {
    const organization = await getOrganizationBySlug(pool, organizationSlug)
    organizationId = organization?.id
  }
  const input = parseOrThrow(createClientUserSchema, {
    email: arg('email'),
    password: arg('password'),
    name: arg('name'),
    organizationId,
    roleKey: roleArg,
  })
  const user = await createClientUser(pool, env, input)
  process.stdout.write(
    `Created client user ${user.email} (${user.id}) as ${input.roleKey} in organization ${input.organizationId}.\n`,
  )
} finally {
  await pool.end()
}
