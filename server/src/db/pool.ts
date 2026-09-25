import pg from 'pg'

export function createPool(connectionString: string) {
  return new pg.Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
  })
}

export type Pool = pg.Pool
export type PoolClient = pg.PoolClient
