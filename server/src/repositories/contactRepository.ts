import { recordIsVisible, type CrmScope } from '../auth/crmScope.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import type { Contact, ContactView } from '../domain/types.ts'
import { addScope, containsPattern, pageSql, SqlWhere, type PageInput, type PageResult } from './crmQuery.ts'
import { mapContact, mapContactView } from './mappers.ts'

type Db = Pool | PoolClient

export type ContactListFilters = {
  q?: string
  organizationId?: string
  companyId?: string
}

const CONTACT_VIEW_FROM = 'FROM contacts ct LEFT JOIN companies co ON co.id = ct.company_id'

export async function listContactsPage(
  db: Db,
  scope: CrmScope,
  filters: ContactListFilters,
  page: PageInput,
): Promise<PageResult<ContactView>> {
  const where = new SqlWhere()
  addScope(where, scope, 'ct.organization_id', filters.organizationId)
  if (filters.q) {
    const pattern = where.param(containsPattern(filters.q))
    where.add(
      `((ct.first_name || ' ' || ct.last_name) ILIKE ${pattern} ESCAPE '\\' OR ct.email ILIKE ${pattern} ESCAPE '\\' OR co.name ILIKE ${pattern} ESCAPE '\\')`,
    )
  }
  if (filters.companyId) where.add(`ct.company_id = ${where.param(filters.companyId)}::uuid`)
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total ${CONTACT_VIEW_FROM} ${where.toSql()}`,
    countParams,
  )
  const limit = pageSql(where, page)
  const result = await db.query(
    `SELECT ct.*, co.name AS company_name ${CONTACT_VIEW_FROM} ${where.toSql()}
     ORDER BY ct.created_at DESC, ct.id DESC ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapContactView), total: Number(count.rows[0]?.total ?? 0) }
}

export async function countContacts(db: Db, scope: CrmScope, organizationId: string | undefined): Promise<number> {
  const where = new SqlWhere()
  addScope(where, scope, 'ct.organization_id', organizationId)
  const result = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM contacts ct ${where.toSql()}`,
    where.params,
  )
  return Number(result.rows[0]?.total ?? 0)
}

export async function getContactViewById(db: Db, id: string, scope: CrmScope): Promise<ContactView | undefined> {
  const result = await db.query(`SELECT ct.*, co.name AS company_name ${CONTACT_VIEW_FROM} WHERE ct.id = $1`, [id])
  const contact = result.rows[0] ? mapContactView(result.rows[0]) : undefined
  if (!contact || !recordIsVisible(scope, contact.organizationId)) return undefined
  return contact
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
