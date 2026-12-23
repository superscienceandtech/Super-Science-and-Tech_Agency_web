export const PERMISSIONS = [
  'crm.leads.read',
  'crm.leads.create',
  'crm.leads.update',
  'crm.leads.assign',
  'crm.companies.read',
  'crm.companies.create',
  'crm.contacts.read',
  'crm.contacts.create',
  'crm.activities.read',
  'crm.activities.create',
  'staff.users.read',
  'staff.users.manage',
  'commercial.accounts.read',
  'commercial.accounts.create',
  'commercial.accounts.update',
  'commercial.proposals.read',
  'commercial.proposals.create',
  'commercial.proposals.update',
  'commercial.proposals.send',
  'commercial.contracts.read',
  'commercial.contracts.create',
  'commercial.contracts.update',
  'commercial.invoices.read',
  'commercial.invoices.create',
  'commercial.invoices.update',
  'commercial.invoices.issue',
  'commercial.payments.read',
  'commercial.payments.create',
  'support.tickets.read',
  'support.tickets.create',
  'support.tickets.update',
  'support.tickets.assign',
  'support.tickets.reply',
  'support.sla.manage',
  'analytics.dashboard.read',
  'analytics.crm.read',
  'analytics.projects.read',
  'analytics.support.read',
  'analytics.commercial.read',
  'analytics.staff.read',
] as const

export type Permission = (typeof PERMISSIONS)[number]

const permissionSet = new Set<string>(PERMISSIONS)

export function isPermission(value: string): value is Permission {
  return permissionSet.has(value)
}

export function assertPermission(value: string): Permission {
  if (!isPermission(value)) {
    throw new Error(`Unknown permission: ${value}`)
  }
  return value
}
