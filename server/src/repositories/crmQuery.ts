import type { CrmScope } from '../auth/crmScope.ts'

export type OrganizationFilter = string | undefined

export type PageInput = { page: number; limit: number }

export type PageResult<T> = { rows: T[]; total: number }

export class SqlWhere {
  private readonly clauses: string[] = []
  readonly params: unknown[] = []

  param(value: unknown): string {
    this.params.push(value)
    return `$${this.params.length}`
  }

  add(clause: string) {
    this.clauses.push(clause)
  }

  toSql(): string {
    return this.clauses.length > 0 ? `WHERE ${this.clauses.join(' AND ')}` : ''
  }
}

/**
 * Restricts rows to the caller's CRM scope, then narrows by the requested organization.
 * A requested organization outside the scope matches nothing; it never widens access.
 */
export function addScope(where: SqlWhere, scope: CrmScope, column: string, organizationFilter: OrganizationFilter) {
  if (organizationFilter === 'unassigned') {
    where.add(`${column} IS NULL`)
    return
  }
  if (organizationFilter) {
    if (!scope.organizationIds.includes(organizationFilter)) {
      where.add('FALSE')
      return
    }
    where.add(`${column} = ${where.param(organizationFilter)}::uuid`)
    return
  }
  where.add(`(${column} IS NULL OR ${column} = ANY(${where.param(scope.organizationIds)}::uuid[]))`)
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`)
}

export function containsPattern(value: string): string {
  return `%${escapeLike(value)}%`
}

export function addDateRange(where: SqlWhere, column: string, from?: string, to?: string) {
  if (from) where.add(`${column} >= ${where.param(from)}::date`)
  if (to) where.add(`${column} < (${where.param(to)}::date + interval '1 day')`)
}

export function pageSql(where: SqlWhere, page: PageInput): string {
  return `LIMIT ${where.param(page.limit)} OFFSET ${where.param((page.page - 1) * page.limit)}`
}
