import { recordIsVisible, type CrmScope } from '../auth/crmScope.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import type { Contact } from '../domain/types.ts'
import { mapContact } from './mappers.ts'

type Db = Pool | PoolClient

export async function listContacts(db: Db, scope: CrmScope): Promise<Contact[]> {
  const result = await db.query(
    `SELECT * FROM contacts
     WHERE organization_id IS NULL OR organization_id = ANY($1::uuid[])
     ORDER BY created_at DESC`,
    [scope.organizationIds],
  )
  return result.rows.map(mapContact)
}

export async function getContactById(db: Db, id: string, scope?: CrmScope): Promise<Contact | undefined> {
  const result = await db.query('SELECT * FROM contacts WHERE id = $1', [id])
  const contact = result.rows[0] ? mapContact(result.rows[0]) : undefined
  if (!contact) return undefined
  if (scope && !recordIsVisible(scope, contact.organizationId)) {
    return undefined
  }
  return contact
}

export async function findUnassignedContactByEmail(db: Db, email: string): Promise<Contact | undefined> {
  const result = await db.query(
    `SELECT * FROM contacts
     WHERE organization_id IS NULL AND lower(email) = lower($1)`,
    [email],
  )
  return result.rows[0] ? mapContact(result.rows[0]) : undefined
}

export async function findContactByEmailInOrganization(
  db: Db,
  email: string,
  organizationId: string | null,
): Promise<Contact | undefined> {
  const result =
    organizationId === null
      ? await db.query(
          `SELECT * FROM contacts WHERE organization_id IS NULL AND lower(email) = lower($1)`,
          [email],
        )
      : await db.query(
          `SELECT * FROM contacts WHERE organization_id = $2 AND lower(email) = lower($1)`,
          [email, organizationId],
        )
  return result.rows[0] ? mapContact(result.rows[0]) : undefined
}

export async function insertContact(
  db: Db,
  input: {
    firstName: string
    lastName: string
    email: string
    phone?: string
    companyId?: string
    jobTitle?: string
    notes?: string
    organizationId?: string | null
  },
): Promise<Contact> {
  const result = await db.query(
    `INSERT INTO contacts (first_name, last_name, email, phone, company_id, job_title, notes, organization_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      input.firstName,
      input.lastName,
      input.email.toLowerCase(),
      input.phone ?? null,
      input.companyId ?? null,
      input.jobTitle ?? null,
      input.notes ?? null,
      input.organizationId ?? null,
    ],
  )
  return mapContact(result.rows[0])
}

export async function updateContactCompany(db: Db, id: string, companyId: string | null): Promise<Contact> {
  const result = await db.query('UPDATE contacts SET company_id = $2 WHERE id = $1 RETURNING *', [id, companyId])
  return mapContact(result.rows[0])
}
