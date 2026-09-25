import type { Pool } from '../db/pool.ts'
import { getCompanyById } from '../repositories/companyRepository.ts'
import { findContactByEmail, insertContact, listContacts } from '../repositories/contactRepository.ts'
import { validationError } from '../validation/errors.ts'
import type { CreateContactInput } from '../validation/schemas.ts'

export function listAllContacts(pool: Pool) {
  return listContacts(pool)
}

export async function createContact(pool: Pool, input: CreateContactInput) {
  if (input.companyId && !(await getCompanyById(pool, input.companyId))) {
    throw validationError('companyId does not match an existing company.')
  }
  const existing = await findContactByEmail(pool, input.email)
  if (existing) throw validationError('A contact with this email already exists.')
  return insertContact(pool, {
    firstName: input.firstName,
    lastName: input.lastName ?? '',
    email: input.email,
    phone: input.phone,
    companyId: input.companyId,
    jobTitle: input.jobTitle,
    notes: input.notes,
  })
}
