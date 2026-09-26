import type { StaffPermission, StaffSessionView } from '../types.ts'

export function hasPermission(session: StaffSessionView | null, permission: StaffPermission): boolean {
  return session?.permissions.includes(permission) ?? false
}

export function canReadLeads(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'crm.leads.read')
}

export function canUpdateLeads(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'crm.leads.update')
}

export function canAssignLeads(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'crm.leads.assign')
}

export function canCreateLeads(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'crm.leads.create')
}

export function canReadCompanies(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'crm.companies.read')
}

export function canCreateCompanies(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'crm.companies.create')
}

export function canReadContacts(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'crm.contacts.read')
}

export function canCreateContacts(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'crm.contacts.create')
}

export function canReadActivities(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'crm.activities.read')
}

export function canCreateActivities(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'crm.activities.create')
}

export function canReadStaff(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'staff.users.read')
}

export function canManageStaff(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'staff.users.manage')
}
