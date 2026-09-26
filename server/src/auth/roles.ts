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

export const ROLE_PERMISSIONS: Record<RoleKey, readonly Permission[]> = {
  VIEWER: CRM_READ,
  STAFF: [...CRM_READ, 'crm.activities.create'],
  SALES: [...CRM_READ, ...CRM_WRITE],
  MANAGER: [...CRM_READ, ...CRM_WRITE, 'staff.users.read'],
  ADMIN: PERMISSIONS,
}

export function permissionsForRoles(roles: readonly RoleKey[]): Permission[] {
  const granted = new Set<Permission>()
  for (const role of roles) {
    for (const permission of ROLE_PERMISSIONS[role]) granted.add(permission)
  }
  return [...granted].sort()
}
