import { recordIsVisible, type CrmScope } from '../auth/crmScope.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import type { AssignableStaff, Lead, LeadSource, LeadStatus, LeadView } from '../domain/types.ts'
import { addDateRange, addScope, containsPattern, pageSql, SqlWhere, type PageInput, type PageResult } from './crmQuery.ts'
import { mapLead, mapLeadView } from './mappers.ts'

type Db = Pool | PoolClient

export type LeadListFilters = {
  q?: string
  status?: LeadStatus
  ownerId?: string | 'unassigned'
  organizationId?: string
  companyId?: string
  contactId?: string
  createdFrom?: string
  createdTo?: string
}

const LEAD_VIEW_FROM = `FROM leads l
  LEFT JOIN companies c ON c.id = l.company_id
  LEFT JOIN staff_users su ON su.id = l.owner_id`

const LEAD_VIEW_SELECT = `SELECT l.*, c.name AS company_name, su.display_name AS owner_name ${LEAD_VIEW_FROM}`

function leadWhere(scope: CrmScope, filters: LeadListFilters): SqlWhere {
  const where = new SqlWhere()
  addScope(where, scope, 'l.organization_id', filters.organizationId)
  if (filters.q) {
    const pattern = where.param(containsPattern(filters.q))
    where.add(
      `(l.name ILIKE ${pattern} ESCAPE '\\' OR l.email ILIKE ${pattern} ESCAPE '\\' OR c.name ILIKE ${pattern} ESCAPE '\\')`,
    )
  }
  if (filters.status) where.add(`l.status = ${where.param(filters.status)}`)
  if (filters.ownerId === 'unassigned') where.add('l.owner_id IS NULL')
  else if (filters.ownerId) where.add(`l.owner_id = ${where.param(filters.ownerId)}::uuid`)
  if (filters.companyId) where.add(`l.company_id = ${where.param(filters.companyId)}::uuid`)
  if (filters.contactId) where.add(`l.contact_id = ${where.param(filters.contactId)}::uuid`)
  addDateRange(where, 'l.created_at', filters.createdFrom, filters.createdTo)
  return where
}

export async function listLeadsPage(
  db: Db,
  scope: CrmScope,
  filters: LeadListFilters,
  page: PageInput,
): Promise<PageResult<LeadView>> {
  const where = leadWhere(scope, filters)
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total ${LEAD_VIEW_FROM} ${where.toSql()}`,
    countParams,
  )
  const limit = pageSql(where, page)
  const result = await db.query(
    `${LEAD_VIEW_SELECT} ${where.toSql()} ORDER BY l.created_at DESC, l.id DESC ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapLeadView), total: Number(count.rows[0]?.total ?? 0) }
}

export type LeadSummaryRow = { status: LeadStatus; total: number; assigned: number; mine: number }

export async function summarizeLeads(
  db: Db,
  scope: CrmScope,
  organizationId: string | undefined,
  staffUserId: string,
): Promise<LeadSummaryRow[]> {
  const where = new SqlWhere()
  addScope(where, scope, 'l.organization_id', organizationId)
  const me = where.param(staffUserId)
  const result = await db.query<LeadSummaryRow>(
    `SELECT l.status,
            count(*)::int AS total,
            count(*) FILTER (WHERE l.owner_id IS NOT NULL)::int AS assigned,
            count(*) FILTER (WHERE l.owner_id = ${me}::uuid)::int AS mine
     FROM leads l
     ${where.toSql()}
     GROUP BY l.status`,
    where.params,
  )
  return result.rows
}

export async function getLeadById(db: Db, id: string, scope?: CrmScope): Promise<Lead | undefined> {
  const result = await db.query('SELECT * FROM leads WHERE id = $1', [id])
  const lead = result.rows[0] ? mapLead(result.rows[0]) : undefined
  if (!lead) return undefined
  if (scope && !recordIsVisible(scope, lead.organizationId)) {
    return undefined
  }
  return lead
}

/** Locks the lead row for the rest of the transaction so concurrent status changes are recorded in order. */
export async function lockLeadById(db: PoolClient, id: string, scope: CrmScope): Promise<Lead | undefined> {
  const result = await db.query('SELECT * FROM leads WHERE id = $1 FOR UPDATE', [id])
  const lead = result.rows[0] ? mapLead(result.rows[0]) : undefined
  if (!lead || !recordIsVisible(scope, lead.organizationId)) return undefined
  return lead
}

export async function getLeadViewById(db: Db, id: string, scope: CrmScope): Promise<LeadView | undefined> {
  const result = await db.query(`${LEAD_VIEW_SELECT} WHERE l.id = $1`, [id])
  const lead = result.rows[0] ? mapLeadView(result.rows[0]) : undefined
  if (!lead || !recordIsVisible(scope, lead.organizationId)) return undefined
  return lead
}

export async function findUnassignedOpenLeadByEmail(db: Db, email: string): Promise<Lead | undefined> {
  const result = await db.query(
    `SELECT * FROM leads
     WHERE organization_id IS NULL
       AND lower(email) = lower($1)
       AND status NOT IN ('WON', 'LOST')
     ORDER BY created_at DESC
     LIMIT 1`,
    [email],
  )
  return result.rows[0] ? mapLead(result.rows[0]) : undefined
}

export async function insertLead(
  db: Db,
  input: {
    status: LeadStatus
    source: LeadSource
    name: string
    email: string
    phone?: string
    companyId?: string
    contactId?: string
    serviceInterest?: string
    projectType?: string
    budgetRange?: string
    timeline?: string
    summary: string
    qualificationNotes?: string
    organizationId?: string | null
  },
): Promise<Lead> {
  const result = await db.query(
    `INSERT INTO leads (
       status, source, name, email, phone, company_id, contact_id,
       service_interest, project_type, budget_range, timeline, summary,
       qualification_notes, organization_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING *`,
    [
      input.status,
      input.source,
      input.name,
      input.email.toLowerCase(),
      input.phone ?? null,
      input.companyId ?? null,
      input.contactId ?? null,
      input.serviceInterest ?? null,
      input.projectType ?? null,
      input.budgetRange ?? null,
      input.timeline ?? null,
      input.summary,
      input.qualificationNotes ?? null,
      input.organizationId ?? null,
    ],
  )
  return mapLead(result.rows[0])
}

export async function updateLead(
  db: Db,
  id: string,
  input: {
    status?: LeadStatus
    qualificationNotes?: string
    summary?: string
  },
): Promise<Lead | undefined> {
  const result = await db.query(
    `UPDATE leads SET
       status = COALESCE($2, status),
       qualification_notes = COALESCE($3, qualification_notes),
       summary = COALESCE($4, summary)
     WHERE id = $1
     RETURNING *`,
    [id, input.status ?? null, input.qualificationNotes ?? null, input.summary ?? null],
  )
  return result.rows[0] ? mapLead(result.rows[0]) : undefined
}

export async function setLeadOwner(db: Db, id: string, ownerId: string | null): Promise<Lead | undefined> {
  const result = await db.query('UPDATE leads SET owner_id = $2 WHERE id = $1 RETURNING *', [id, ownerId])
  return result.rows[0] ? mapLead(result.rows[0]) : undefined
}

/**
 * Staff who may own a lead: ACTIVE, able to read leads, and inside the lead's scope.
 * Organization leads require an active membership in that organization.
 * Unassigned intake is limited to the actor, staff sharing an active organization with the actor,
 * or, when the actor has no memberships, other staff without memberships.
 */
export async function listAssignableStaff(
  db: Db,
  input: {
    leadOrganizationId: string | null
    actorStaffUserId: string
    actorOrganizationIds: string[]
    candidateId?: string
  },
): Promise<AssignableStaff[]> {
  const params: unknown[] = [input.leadOrganizationId, input.actorStaffUserId, input.actorOrganizationIds]
  let candidate = ''
  if (input.candidateId) {
    params.push(input.candidateId)
    candidate = 'AND su.id = $4::uuid'
  }
  const result = await db.query<{ id: string; display_name: string }>(
    `SELECT su.id, su.display_name
     FROM staff_users su
     WHERE su.status = 'ACTIVE'
       AND EXISTS (
         SELECT 1
         FROM staff_user_roles sur
         JOIN role_permissions rp ON rp.role_id = sur.role_id
         JOIN permissions p ON p.id = rp.permission_id
         WHERE sur.staff_user_id = su.id AND p.key = 'crm.leads.read'
       )
       AND (
         (
           $1::uuid IS NOT NULL AND EXISTS (
             SELECT 1
             FROM staff_user_organizations suo
             JOIN organizations o ON o.id = suo.organization_id
             WHERE suo.staff_user_id = su.id AND suo.organization_id = $1::uuid AND o.status = 'ACTIVE'
           )
         )
         OR (
           $1::uuid IS NULL AND (
             su.id = $2::uuid
             OR EXISTS (
               SELECT 1
               FROM staff_user_organizations suo
               JOIN organizations o ON o.id = suo.organization_id
               WHERE suo.staff_user_id = su.id AND o.status = 'ACTIVE' AND suo.organization_id = ANY($3::uuid[])
             )
             OR (
               cardinality($3::uuid[]) = 0 AND NOT EXISTS (
                 SELECT 1
                 FROM staff_user_organizations suo
                 JOIN organizations o ON o.id = suo.organization_id
                 WHERE suo.staff_user_id = su.id AND o.status = 'ACTIVE'
               )
             )
           )
         )
       )
       ${candidate}
     ORDER BY su.display_name, su.id
     LIMIT 100`,
    params,
  )
  return result.rows.map((row) => ({ id: row.id, displayName: row.display_name }))
}
