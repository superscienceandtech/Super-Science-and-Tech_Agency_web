import { loadConfig } from '../config/env.ts'
import { createPool } from '../db/pool.ts'
import { migrate } from '../db/migrate.ts'
import { findStaffUserByEmail } from './staffUserRepository.ts'
import { isRoleKey } from './roles.ts'
import { normalizeStaffEmail } from './domain.ts'
import { removeStaffRole } from './staffManagement.ts'

function arg(name: string) {
  const index = process.argv.indexOf(`--${name}`)
  if (index < 0 || !process.argv[index + 1]) return undefined
  return process.argv[index + 1]
}

const email = arg('email')
const roleKey = arg('role')
if (!email || !roleKey || !isRoleKey(roleKey)) {
  throw new Error('Usage: staff:remove-role --email you@example.com --role SALES')
}

const env = loadConfig()
const pool = createPool(env.DATABASE_URL)
try {
  await migrate(pool)
  const user = await findStaffUserByEmail(pool, normalizeStaffEmail(email))
  if (!user) throw new Error('Staff user not found.')
  await removeStaffRole(pool, { staffUserId: user.id, roleKey })
  process.stdout.write(`Removed ${roleKey} from ${user.email}\n`)
} finally {
  await pool.end()
}
