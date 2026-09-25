import type { CrmScope } from '../auth/crmScope.ts'
import { resolveCreateOrganizationId } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { insertCompany, listCompanies } from '../repositories/companyRepository.ts'
import type { CreateCompanyInput } from '../validation/schemas.ts'

export function listAllCompanies(pool: Pool, scope: CrmScope) {
  return listCompanies(pool, scope)
}

export function createCompany(pool: Pool, input: CreateCompanyInput, scope: CrmScope) {
  const organizationId = resolveCreateOrganizationId(scope, input.organizationId)
  return insertCompany(pool, { ...input, organizationId })
}
