import type { Pool, PoolClient } from '../db/pool.ts'
import { containsPattern, pageSql, SqlWhere, type PageInput, type PageResult } from '../repositories/crmQuery.ts'
import { iso, isoOrNull, setClause } from './rows.ts'
import { addCommercialScope, type CommercialScope } from './scope.ts'
import type { Proposal, ProposalStatus, Totals } from './types.ts'

type Db = Pool | PoolClient

type ProposalRow = {
  id: string
  created_at: Date
  updated_at: Date
  organization_id: string
  commercial_account_id: string
  account_name: string
  proposal_number: string
  title: string
  status: ProposalStatus
  currency: string
  subtotal: string
  discount: string
  tax: string
  total: string
  valid_until: string | null
  notes: string | null
  sent_at: Date | null
  viewed_at: Date | null
  accepted_at: Date | null
  rejected_at: Date | null
}

const PROPOSAL_SELECT = `
  SELECT p.id, p.created_at, p.updated_at, p.organization_id, p.commercial_account_id, a.name AS account_name,
         p.proposal_number, p.title, p.status, p.currency,
         p.subtotal::text AS subtotal, p.discount::text AS discount, p.tax::text AS tax, p.total::text AS total,
         p.valid_until::text AS valid_until, p.notes, p.sent_at, p.viewed_at, p.accepted_at, p.rejected_at
  FROM proposals p
  JOIN commercial_accounts a ON a.id = p.commercial_account_id`

function mapProposal(row: ProposalRow): Proposal {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    organizationId: row.organization_id,
    accountId: row.commercial_account_id,
    accountName: row.account_name,
    proposalNumber: row.proposal_number,
    title: row.title,
    status: row.status,
    currency: row.currency,
    subtotal: row.subtotal,
    discount: row.discount,
    tax: row.tax,
    total: row.total,
    validUntil: row.valid_until,
    notes: row.notes,
    sentAt: isoOrNull(row.sent_at),
    viewedAt: isoOrNull(row.viewed_at),
    acceptedAt: isoOrNull(row.accepted_at),
    rejectedAt: isoOrNull(row.rejected_at),
  }
}

export type ProposalListFilters = {
  q?: string
  status?: ProposalStatus
  organizationId?: string
  accountId?: string
}

export async function listProposalsPage(
  db: Db,
  scope: CommercialScope,
  filters: ProposalListFilters,
  page: PageInput,
): Promise<PageResult<Proposal>> {
  const where = new SqlWhere()
  addCommercialScope(where, scope, 'p.organization_id', filters.organizationId)
  if (filters.q) {
    const pattern = where.param(containsPattern(filters.q))
    where.add(`(p.title ILIKE ${pattern} ESCAPE '\\' OR p.proposal_number ILIKE ${pattern} ESCAPE '\\' OR a.name ILIKE ${pattern} ESCAPE '\\')`)
  }
  if (filters.status) where.add(`p.status = ${where.param(filters.status)}`)
  if (filters.accountId) where.add(`p.commercial_account_id = ${where.param(filters.accountId)}::uuid`)
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM proposals p JOIN commercial_accounts a ON a.id = p.commercial_account_id ${where.toSql()}`,
    countParams,
  )
  const limit = pageSql(where, page)
  const result = await db.query<ProposalRow>(
    `${PROPOSAL_SELECT} ${where.toSql()} ORDER BY p.created_at DESC, p.id DESC ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapProposal), total: Number(count.rows[0]?.total ?? 0) }
}

export async function getProposalInScope(
  db: Db,
  id: string,
  scope: CommercialScope,
  lock: '' | 'FOR UPDATE OF p' = '',
): Promise<Proposal | undefined> {
  const result = await db.query<ProposalRow>(
    `${PROPOSAL_SELECT} WHERE p.id = $1 AND p.organization_id = ANY($2::uuid[]) ${lock}`,
    [id, scope.organizationIds],
  )
  return result.rows[0] ? mapProposal(result.rows[0]) : undefined
}

export async function insertProposal(
  client: PoolClient,
  input: {
    organizationId: string
    accountId: string
    proposalNumber: string
    title: string
    currency: string
    validUntil?: string
    notes?: string
    totals: Totals
    createdBy: string
  },
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO proposals (
       organization_id, commercial_account_id, proposal_number, title, currency,
       subtotal, discount, tax, total, valid_until, notes, created_by_staff_user_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING id`,
    [
      input.organizationId,
      input.accountId,
      input.proposalNumber,
      input.title,
      input.currency,
      input.totals.subtotal,
      input.totals.discount,
      input.totals.tax,
      input.totals.total,
      input.validUntil ?? null,
      input.notes ?? null,
      input.createdBy,
    ],
  )
  return result.rows[0].id
}

const PROPOSAL_COLUMNS = {
  title: 'title',
  validUntil: 'valid_until',
  notes: 'notes',
  status: 'status',
  subtotal: 'subtotal',
  discount: 'discount',
  tax: 'tax',
  total: 'total',
}

const PROPOSAL_STATUS_TIMESTAMPS: Partial<Record<ProposalStatus, string>> = {
  SENT: 'sent_at',
  VIEWED: 'viewed_at',
  ACCEPTED: 'accepted_at',
  REJECTED: 'rejected_at',
}

export async function updateProposal(client: PoolClient, id: string, fields: Record<string, unknown>) {
  const params: unknown[] = []
  const sets = setClause(fields, PROPOSAL_COLUMNS, params)
  const status = fields.status as ProposalStatus | undefined
  const stamp = status ? PROPOSAL_STATUS_TIMESTAMPS[status] : undefined
  if (stamp) sets.push(`${stamp} = now()`)
  if (sets.length === 0) return
  params.push(id)
  await client.query(`UPDATE proposals SET ${sets.join(', ')} WHERE id = $${params.length}`, params)
}

/** Proposal referenced by a contract or invoice: same account, and accepted. */
export async function findProposalForAccount(
  db: Db,
  proposalId: string,
  accountId: string,
): Promise<{ id: string; status: ProposalStatus } | undefined> {
  const result = await db.query<{ id: string; status: ProposalStatus }>(
    'SELECT id, status FROM proposals WHERE id = $1 AND commercial_account_id = $2',
    [proposalId, accountId],
  )
  return result.rows[0]
}
