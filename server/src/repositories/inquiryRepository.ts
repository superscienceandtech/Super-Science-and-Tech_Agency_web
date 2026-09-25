import type { Pool, PoolClient } from '../db/pool.ts'
import type { ProjectInquiry } from '../domain/types.ts'
import { mapInquiry } from './mappers.ts'

type Db = Pool | PoolClient

export async function insertInquiry(
  db: Db,
  input: {
    name: string
    email: string
    phone?: string
    companyName?: string
    industry?: string
    projectType: string
    serviceInterest?: string
    budgetRange?: string
    timeline?: string
    problem: string
    outcome?: string
    currentSystem?: string
    additional?: string
    source: string
    sourceUrl?: string
    consent: boolean
    contactId?: string
    companyId?: string
    leadId?: string
  },
): Promise<ProjectInquiry> {
  const result = await db.query(
    `INSERT INTO project_inquiries (
       name, email, phone, company_name, industry, project_type, service_interest,
       budget_range, timeline, problem, outcome, current_system, additional,
       source, source_url, consent, contact_id, company_id, lead_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
     RETURNING *`,
    [
      input.name,
      input.email.toLowerCase(),
      input.phone ?? null,
      input.companyName ?? null,
      input.industry ?? null,
      input.projectType,
      input.serviceInterest ?? null,
      input.budgetRange ?? null,
      input.timeline ?? null,
      input.problem,
      input.outcome ?? null,
      input.currentSystem ?? null,
      input.additional ?? null,
      input.source,
      input.sourceUrl ?? null,
      input.consent,
      input.contactId ?? null,
      input.companyId ?? null,
      input.leadId ?? null,
    ],
  )
  return mapInquiry(result.rows[0])
}

export async function attachInquiryLead(db: Db, inquiryId: string, leadId: string): Promise<ProjectInquiry> {
  const result = await db.query('UPDATE project_inquiries SET lead_id = $2 WHERE id = $1 RETURNING *', [
    inquiryId,
    leadId,
  ])
  return mapInquiry(result.rows[0])
}
