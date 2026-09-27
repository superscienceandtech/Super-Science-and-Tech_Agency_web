import { loadConfig } from '../config/env.ts'
import { migrate } from '../db/migrate.ts'
import { createPool } from '../db/pool.ts'
import { runDueSchedules } from './reportScheduler.ts'

/**
 * Generates due scheduled reports once and exits. Run it from an external scheduler (cron, a platform
 * job, or a Windows scheduled task), e.g. every 15 minutes. Output is stored for download; nothing is sent.
 */
const env = loadConfig()
const pool = createPool(env.DATABASE_URL)
try {
  await migrate(pool)
  const outcomes = await runDueSchedules(pool)
  const count = (status: string) => outcomes.filter((outcome) => outcome.status === status).length
  process.stdout.write(
    `Processed ${outcomes.length} due schedules: ${count('SUCCEEDED')} succeeded, ${count('SKIPPED')} skipped, ${count('FAILED')} failed.\n`,
  )
} finally {
  await pool.end()
}
