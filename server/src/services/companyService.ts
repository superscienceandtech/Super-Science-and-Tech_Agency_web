import type { Pool } from '../db/pool.ts'
import { insertCompany, listCompanies } from '../repositories/companyRepository.ts'
import type { CreateCompanyInput } from '../validation/schemas.ts'

export function listAllCompanies(pool: Pool) {
  return listCompanies(pool)
}

export function createCompany(pool: Pool, input: CreateCompanyInput) {
  return insertCompany(pool, input)
}
