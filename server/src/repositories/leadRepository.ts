import { recordIsVisible, type CrmScope } from '../auth/crmScope.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import type { Lead, LeadSource, LeadStatus } from '../domain/types.ts'
import { mapLead } from './mappers.ts'

type Db = Pool | PoolClient

export async function listLeads(db: Db, scope: CrmScope): Promise<Lead[]> {
  const result = await db.query(
    `SELECT * FROM leads
     WHERE organization_id IS NULL OR organization_id = ANY($1::uuid[])
     ORDER BY created_at DESC`,
    [scope.organizationIds],
  )
  return result.rows.map(mapLead)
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
    ownerId?: string
    organizationId?: string | null
  },
): Promise<Lead> {
  const result = await db.query(
    `INSERT INTO leads (
       status, source, name, email, phone, company_id, contact_id,
       service_interest, project_type, budget_range, timeline, summary,
       qualification_notes, owner_id, organization_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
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
      input.ownerId ?? null,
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
    ownerId?: string | null
    summary?: string
  },
): Promise<Lead | undefined> {
  const result = await db.query(
    `UPDATE leads SET
       status = COALESCE($2, status),
       qualification_notes = COALESCE($3, qualification_notes),
       owner_id = CASE WHEN $4::text = 'skip' THEN owner_id ELSE $5::uuid END,
       summary = COALESCE($6, summary)
     WHERE id = $1
     RETURNING *`,
    [
      id,
      input.status ?? null,
      input.qualificationNotes ?? null,
      input.ownerId === undefined ? 'skip' : 'set',
      input.ownerId ?? null,
      input.summary ?? null,
    ],
  )
  return result.rows[0] ? mapLead(result.rows[0]) : undefined
}
