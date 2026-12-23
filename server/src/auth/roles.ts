import { PERMISSIONS, type Permission } from './permissions.ts'

export const ROLE_KEYS = ['ADMIN', 'MANAGER', 'SALES', 'STAFF', 'VIEWER'] as const
export type RoleKey = (typeof ROLE_KEYS)[number]

const roleSet = new Set<string>(ROLE_KEYS)

export function isRoleKey(value: string): value is RoleKey {
  return roleSet.has(value)
}

const CRM_READ = [
  'crm.leads.read',
  'crm.companies.read',
  'crm.contacts.read',
  'crm.activities.read',
] as const satisfies readonly Permission[]

const CRM_WRITE = [
  'crm.leads.create',
  'crm.leads.update',
  'crm.leads.assign',
  'crm.companies.create',
  'crm.contacts.create',
  'crm.activities.create',
] as const satisfies readonly Permission[]

const COMMERCIAL_SALES = [
  'commercial.accounts.read',
  'commercial.accounts.create',
  'commercial.accounts.update',
  'commercial.proposals.read',
  'commercial.proposals.create',
  'commercial.proposals.update',
  'commercial.proposals.send',
  'commercial.contracts.read',
] as const satisfies readonly Permission[]

const COMMERCIAL_ALL = PERMISSIONS.filter((permission) => permission.startsWith('commercial.'))
const SUPPORT_ALL = PERMISSIONS.filter((permission) => permission.startsWith('support.'))
const ANALYTICS_ALL = PERMISSIONS.filter((permission) => permission.startsWith('analytics.'))

// VIEWER and STAFF are CRM roles; financial records are outside their scope.
// Support: VIEWER reads, STAFF reads and replies, SALES has no support duties, MANAGER runs the queue.
// Analytics: VIEWER has none. Every dashboard section also needs the domain read permission, so it never widens access.
// Staff operational analytics and SLA configuration reach MANAGER through the prefix groups, and ADMIN; no other role.
export const ROLE_PERMISSIONS: Record<RoleKey, readonly Permission[]> = {
  VIEWER: [...CRM_READ, 'support.tickets.read'],
  STAFF: [...CRM_READ, 'crm.activities.create', 'support.tickets.read', 'support.tickets.reply', 'analytics.dashboard.read'],
  SALES: [...CRM_READ, ...CRM_WRITE, ...COMMERCIAL_SALES, 'analytics.dashboard.read', 'analytics.crm.read'],
  MANAGER: [...CRM_READ, ...CRM_WRITE, 'staff.users.read', ...COMMERCIAL_ALL, ...SUPPORT_ALL, ...ANALYTICS_ALL],
  ADMIN: PERMISSIONS,
}

export function permissionsForRoles(roles: readonly RoleKey[]): Permission[] {
  const granted = new Set<Permission>()
  for (const role of roles) {
    for (const permission of ROLE_PERMISSIONS[role]) granted.add(permission)
  }
  return [...granted].sort()
}
