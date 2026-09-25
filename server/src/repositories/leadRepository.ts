import type { Pool, PoolClient } from '../db/pool.ts'
import type { Lead, LeadSource, LeadStatus } from '../domain/types.ts'
import { mapLead } from './mappers.ts'

type Db = Pool | PoolClient

export async function listLeads(db: Db): Promise<Lead[]> {
  const result = await db.query('SELECT * FROM leads ORDER BY created_at DESC')
  return result.rows.map(mapLead)
}

export async function getLeadById(db: Db, id: string): Promise<Lead | undefined> {
  const result = await db.query('SELECT * FROM leads WHERE id = $1', [id])
  return result.rows[0] ? mapLead(result.rows[0]) : undefined
}

export async function findOpenLeadByEmail(db: Db, email: string): Promise<Lead | undefined> {
  const result = await db.query(
    `SELECT * FROM leads
     WHERE lower(email) = lower($1) AND status NOT IN ('WON', 'LOST')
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
  },
): Promise<Lead> {
  const result = await db.query(
    `INSERT INTO leads (
       status, source, name, email, phone, company_id, contact_id,
       service_interest, project_type, budget_range, timeline, summary,
       qualification_notes, owner_id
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
      input.ownerId ?? null,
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
