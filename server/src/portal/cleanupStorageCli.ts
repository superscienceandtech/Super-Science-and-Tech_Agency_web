import { loadConfig } from '../config/env.ts'
import { createPool } from '../db/pool.ts'
import { migrate } from '../db/migrate.ts'
import { createStorageProvider } from '../storage/factory.ts'
import { cleanupOrphanedStorageObjects } from './documentIngest.ts'

const env = loadConfig()
const pool = createPool(env.DATABASE_URL)
const storage = createStorageProvider(env)
try {
  await migrate(pool)
  const result = await cleanupOrphanedStorageObjects(pool, storage)
  process.stdout.write(`Scanned ${result.scanned} stored objects. Removed ${result.removed} orphans.\n`)
} finally {
  await pool.end()
}