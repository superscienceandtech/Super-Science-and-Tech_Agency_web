import type { Pool, PoolClient } from '../db/pool.ts'
import type { SqlWhere } from '../repositories/crmQuery.ts'
import { bucketStarts, type Bucket, type ResolvedRange } from './dateRange.ts'

export type Db = Pool | PoolClient

/** Per-currency total. Currencies are never added together or converted. Amounts are NUMERIC strings. */
export type CurrencyAmount = { currency: string; amount: string; count: number }

/** A ratio with its parts. `percent` is null when the denominator is 0 (the rate is undefined, not zero). */
export type Rate = { numerator: number; denominator: number; percent: number | null }

export type SeriesPoint<K extends string> = { start: string } & Record<K, number>
export type Series<K extends string> = { bucket: Bucket; points: Array<SeriesPoint<K>> }

export function zeroCounts<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>
}

export function isKey<K extends string>(keys: readonly K[], value: string): value is K {
  return (keys as readonly string[]).includes(value)
}

export function rate(numerator: number, denominator: number): Rate {
  return {
    numerator,
    denominator,
    percent: denominator > 0 ? Math.round((numerator * 1000) / denominator) / 10 : null,
  }
}

/** Bound parameters for a half-open period [start, end). */
export function periodParams(where: SqlWhere, range: ResolvedRange) {
  return { start: `${where.param(range.start)}::timestamptz`, end: `${where.param(range.end)}::timestamptz` }
}

export function inPeriod(column: string, period: { start: string; end: string }) {
  return `(${column} >= ${period.start} AND ${column} < ${period.end})`
}

/**
 * Counts rows per bucket of local time in the range's timezone for one timestamp column. `from` must
 * alias the table so that `column` resolves, and `where` must already hold the scope. Missing buckets are zero-filled.
 */
export async function countSeries(
  db: Db,
  input: { from: string; column: string; where: SqlWhere; range: ResolvedRange },
): Promise<Map<string, number>> {
  const { where, range } = input
  const period = periodParams(where, range)
  where.add(inPeriod(input.column, period))
  const bucket = where.param(range.bucket)
  const timezone = where.param(range.timezone)
  const result = await db.query<{ bucket: string; total: number }>(
    `SELECT to_char(date_trunc(${bucket}::text, ${input.column} AT TIME ZONE ${timezone}::text), 'YYYY-MM-DD') AS bucket,
            count(*)::int AS total
     ${input.from}
     ${where.toSql()}
     GROUP BY 1`,
    where.params,
  )
  return new Map(result.rows.map((row) => [row.bucket, row.total]))
}

export function buildSeries<K extends string>(range: ResolvedRange, columns: Record<K, Map<string, number>>): Series<K> {
  const keys = Object.keys(columns) as K[]
  return {
    bucket: range.bucket,
    points: bucketStarts(range).map((start) => {
      const point = { start } as SeriesPoint<K>
      for (const key of keys) (point as Record<string, number | string>)[key] = columns[key].get(start) ?? 0
      return point
    }),
  }
}

/** SUM of a NUMERIC(18,2) column per currency, computed by PostgreSQL. */
export async function sumByCurrency(
  db: Db,
  input: { table: string; alias: string; column: string; where: SqlWhere },
): Promise<CurrencyAmount[]> {
  const { alias, where } = input
  const result = await db.query<{ currency: string; amount: string; total: number }>(
    `SELECT ${alias}.currency, sum(${alias}.${input.column})::numeric(18, 2)::text AS amount, count(*)::int AS total
     FROM ${input.table} ${alias}
     ${where.toSql()}
     GROUP BY ${alias}.currency
     ORDER BY ${alias}.currency`,
    where.params,
  )
  return result.rows.map((row) => ({ currency: row.currency, amount: row.amount, count: row.total }))
}
