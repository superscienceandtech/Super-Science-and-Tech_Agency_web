import type { Pool, PoolClient } from '../db/pool.ts'
import { mapItem, type ItemRow } from './rows.ts'
import type { LineItem } from './types.ts'

type Db = Pool | PoolClient

const ITEM_TABLES = {
  proposal: { table: 'proposal_items', parent: 'proposal_id' },
  invoice: { table: 'invoice_items', parent: 'invoice_id' },
} as const

export type ItemOwner = keyof typeof ITEM_TABLES

const ITEM_COLUMNS = 'position, description, quantity::text AS quantity, unit_price::text AS unit_price, discount::text AS discount, tax::text AS tax, line_total::text AS line_total'

export async function listItems(db: Db, owner: ItemOwner, parentId: string): Promise<LineItem[]> {
  const { table, parent } = ITEM_TABLES[owner]
  const result = await db.query<ItemRow>(
    `SELECT ${ITEM_COLUMNS} FROM ${table} WHERE ${parent} = $1 ORDER BY position`,
    [parentId],
  )
  return result.rows.map(mapItem)
}

export async function countItems(db: Db, owner: ItemOwner, parentId: string): Promise<number> {
  const { table, parent } = ITEM_TABLES[owner]
  const result = await db.query<{ total: string }>(`SELECT count(*)::text AS total FROM ${table} WHERE ${parent} = $1`, [
    parentId,
  ])
  return Number(result.rows[0]?.total ?? 0)
}

/** Draft-only: replaces the full item list with server-priced rows in one statement. */
export async function replaceItems(client: PoolClient, owner: ItemOwner, parentId: string, items: LineItem[]) {
  const { table, parent } = ITEM_TABLES[owner]
  await client.query(`DELETE FROM ${table} WHERE ${parent} = $1`, [parentId])
  if (items.length === 0) return
  await client.query(
    `INSERT INTO ${table} (${parent}, position, description, quantity, unit_price, discount, tax, line_total)
     SELECT $1, *
     FROM unnest($2::int[], $3::text[], $4::numeric[], $5::numeric[], $6::numeric[], $7::numeric[], $8::numeric[])`,
    [
      parentId,
      items.map((item) => item.position),
      items.map((item) => item.description),
      items.map((item) => item.quantity),
      items.map((item) => item.unitPrice),
      items.map((item) => item.discount),
      items.map((item) => item.tax),
      items.map((item) => item.lineTotal),
    ],
  )
}
