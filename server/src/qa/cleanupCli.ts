import { loadConfig } from '../config/env.ts'
import { createPool } from '../db/pool.ts'
import { cleanupMode, CleanupRefused, describePlan, executeCleanup, planCleanup } from './cleanup.ts'

/** npm run qa:cleanup [-- --confirm]. Without --confirm it only prints what would be removed. */
const env = loadConfig()
let mode: 'dry-run' | 'confirm'
try {
  mode = cleanupMode(env, process.argv.slice(2))
} catch (error) {
  if (error instanceof CleanupRefused) {
    process.stderr.write(`Refused: ${error.message}\n`)
    process.exit(1)
  }
  throw error
}

const pool = createPool(env.DATABASE_URL)
try {
  if (mode === 'dry-run') {
    process.stdout.write(`Dry run. Nothing was deleted.\n${describePlan(await planCleanup(pool))}\nRe-run with --confirm to delete these records.\n`)
  } else {
    const plan = await executeCleanup(pool)
    process.stdout.write(`Deleted:\n${describePlan(plan)}\n`)
  }
} finally {
  await pool.end()
}
