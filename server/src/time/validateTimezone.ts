import type { Pool, PoolClient } from '../db/pool.ts'
import { validationError } from '../validation/errors.ts'
import { isIanaTimezone } from './timezone.ts'

export const TIMEZONE_MESSAGE = 'timezone must be an IANA timezone such as UTC, Asia/Dhaka, or America/New_York.'

/** Analytics SQL uses AT TIME ZONE, so a stored timezone must be known to PostgreSQL as well as to the runtime. */
export async function assertSupportedTimezone(db: Pool | PoolClient, timezone: string): Promise<void> {
  if (!isIanaTimezone(timezone)) throw validationError(TIMEZONE_MESSAGE)
  const known = await db.query('SELECT 1 FROM pg_timezone_names WHERE name = $1', [timezone])
  if ((known.rowCount ?? 0) === 0) throw validationError(TIMEZONE_MESSAGE)
}
