import { loadConfig } from './config/env.ts'
import { createPool } from './db/pool.ts'
import { migrate } from './db/migrate.ts'
import { createApp } from './app.ts'
import { log } from './logging/logger.ts'

const env = loadConfig()
const pool = createPool(env.DATABASE_URL)

try {
  await migrate(pool)
} catch (error) {
  log('error', 'migration_failed', { status: 1 })
  throw error
}

const app = createApp({ env, pool })
const server = app.listen(env.API_PORT, env.API_HOST, () => {
  log('info', 'api_listening', { route: `http://${env.API_HOST}:${env.API_PORT}` })
  if (env.STAFF_ROUTES_ENABLED) {
    log('warn', 'staff_routes_enabled_auth_required', {
      route: '/api/v1/leads|/api/v1/companies|/api/v1/contacts',
    })
  }
})

const shutdown = async () => {
  server.close()
  await pool.end()
}

process.on('SIGINT', () => void shutdown())
process.on('SIGTERM', () => void shutdown())
