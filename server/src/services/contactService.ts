import type { CrmScope } from '../auth/crmScope.ts'
import { resolveCreateOrganizationId } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { getCompanyById } from '../repositories/companyRepository.ts'
import {
  findContactByEmailInOrganization,
  insertContact,
  listContacts,
} from '../repositories/contactRepository.ts'
import { validationError } from '../validation/errors.ts'
import type { CreateContactInput } from '../validation/schemas.ts'

export function listAllContacts(pool: Pool, scope: CrmScope) {
  return listContacts(pool, scope)
}

export async function createContact(pool: Pool, input: CreateContactInput, scope: CrmScope) {
  const organizationId = resolveCreateOrganizationId(scope, input.organizationId)
  if (input.companyId) {
    const company = await getCompanyById(pool, input.companyId, scope)
    if (!company) throw validationError('companyId does not match an existing company.')
    if (company.organizationId !== organizationId) {
      throw validationError('companyId does not belong to the same organization.')
    }
  }
  const existing = await findContactByEmailInOrganization(pool, input.email, organizationId)
  if (existing) throw validationError('A contact with this email already exists.')
  return insertContact(pool, {
    firstName: input.firstName,
    lastName: input.lastName ?? '',
    email: input.email,
    phone: input.phone,
    companyId: input.companyId,
    jobTitle: input.jobTitle,
    notes: input.notes,
    organizationId,
  })
}
