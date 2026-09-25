import { loadConfig } from '../config/env.ts'
import { createPool } from '../db/pool.ts'
import { migrate } from '../db/migrate.ts'
import { parseOrThrow } from '../validation/parse.ts'
import { createStaffUser } from './authService.ts'
import { createStaffUserSchema } from './validation.ts'

function arg(name: string) {
  const index = process.argv.indexOf(`--${name}`)
  if (index < 0 || !process.argv[index + 1]) return undefined
  return process.argv[index + 1]
}

const env = loadConfig()
const input = parseOrThrow(createStaffUserSchema, {
  email: arg('email'),
  password: arg('password'),
  displayName: arg('name') ?? arg('display-name'),
})

const pool = createPool(env.DATABASE_URL)
try {
  await migrate(pool)
  const user = await createStaffUser(pool, env, input)
  process.stdout.write(`Created staff user ${user.email} (${user.id}) with no role. Assign one with staff:assign-role.\n`)
} finally {
  await pool.end()
}
