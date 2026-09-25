import { loadConfig } from '../config/env.ts'
import { createPool } from './pool.ts'
import { migrate, resetDatabase } from './migrate.ts'

const command = process.argv[2]

async function main() {
  const env = loadConfig()
  if (command === 'reset' && env.NODE_ENV === 'production') {
    throw new Error('db:reset is not allowed when NODE_ENV=production.')
  }

  const pool = createPool(env.DATABASE_URL)
  try {
    if (command === 'reset') await resetDatabase(pool)
    else if (command === 'migrate' || !command) await migrate(pool)
    else throw new Error(`Unknown command: ${command}`)
  } finally {
    await pool.end()
  }
}

await main()
