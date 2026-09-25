import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'

export function healthController(pool: Pool) {
  return async (_req: Request, res: Response) => {
    try {
      await pool.query('SELECT 1')
      res.json({ status: 'ok', db: 'up' })
    } catch {
      res.status(503).json({ status: 'degraded', db: 'down' })
    }
  }
}
