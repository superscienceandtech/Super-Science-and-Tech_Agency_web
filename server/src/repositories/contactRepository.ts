import type { Pool, PoolClient } from '../db/pool.ts'
import type { Contact } from '../domain/types.ts'
import { mapContact } from './mappers.ts'

type Db = Pool | PoolClient

export async function listContacts(db: Db): Promise<Contact[]> {
  const result = await db.query('SELECT * FROM contacts ORDER BY created_at DESC')
  return result.rows.map(mapContact)
}

export async function getContactById(db: Db, id: string): Promise<Contact | undefined> {
  const result = await db.query('SELECT * FROM contacts WHERE id = $1', [id])
  return result.rows[0] ? mapContact(result.rows[0]) : undefined
}

export async function findContactByEmail(db: Db, email: string): Promise<Contact | undefined> {
  const result = await db.query('SELECT * FROM contacts WHERE lower(email) = lower($1)', [email])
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
  },
): Promise<Contact> {
  const result = await db.query(
    `INSERT INTO contacts (first_name, last_name, email, phone, company_id, job_title, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      input.firstName,
      input.lastName,
      input.email.toLowerCase(),
      input.phone ?? null,
      input.companyId ?? null,
      input.jobTitle ?? null,
      input.notes ?? null,
    ],
  )
  return mapContact(result.rows[0])
}

export async function updateContactCompany(db: Db, id: string, companyId: string | null): Promise<Contact> {
  const result = await db.query('UPDATE contacts SET company_id = $2 WHERE id = $1 RETURNING *', [id, companyId])
  return mapContact(result.rows[0])
}
