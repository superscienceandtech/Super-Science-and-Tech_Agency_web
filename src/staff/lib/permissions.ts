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

/** Support is a navigation hint too; every support endpoint re-checks the permission and organization. */
export function canReadSupport(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'support.tickets.read')
}

export function canCreateSupport(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'support.tickets.create')
}

export function canReplySupport(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'support.tickets.reply')
}

export function canUpdateSupport(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'support.tickets.update')
}

export function canAssignSupport(session: StaffSessionView | null): boolean {
  return hasPermission(session, 'support.tickets.assign')
}

export const COMMERCIAL_READ_PERMISSIONS = [
  'commercial.accounts.read',
  'commercial.proposals.read',
  'commercial.contracts.read',
  'commercial.invoices.read',
  'commercial.payments.read',
] as const satisfies readonly StaffPermission[]

/** Navigation hint only. The API checks every commercial permission again. */
export function canReadCommercial(session: StaffSessionView | null): boolean {
  return COMMERCIAL_READ_PERMISSIONS.some((permission) => hasPermission(session, permission))
}

export const ANALYTICS_PERMISSIONS = [
  'analytics.dashboard.read',
  'analytics.crm.read',
  'analytics.projects.read',
  'analytics.support.read',
  'analytics.commercial.read',
  'analytics.staff.read',
] as const satisfies readonly StaffPermission[]

export function canReadAnalytics(session: StaffSessionView | null): boolean {
  return ANALYTICS_PERMISSIONS.some((permission) => hasPermission(session, permission))
}

export type AnalyticsArea = 'overview' | 'crm' | 'projects' | 'support' | 'commercial' | 'staff' | 'reports'

/** Mirrors the API: an analytics area also needs the domain read permission behind it. */
export function canReadAnalyticsArea(session: StaffSessionView | null, area: AnalyticsArea): boolean {
  const can = (permission: StaffPermission) => hasPermission(session, permission)
  switch (area) {
    case 'overview':
      return can('analytics.dashboard.read')
    case 'crm':
      return can('analytics.crm.read') && can('crm.leads.read')
    case 'projects':
      return can('analytics.projects.read')
    case 'support':
      return can('analytics.support.read') && can('support.tickets.read')
    case 'commercial':
      return can('analytics.commercial.read') && canReadCommercial(session)
    case 'staff':
      return can('analytics.staff.read')
    case 'reports':
      return canReadAnalytics(session)
  }
}

const REPORT_PERMISSIONS = {
  organizations: ['analytics.dashboard.read'],
  crm: ['analytics.crm.read', 'crm.leads.read'],
  projects: ['analytics.projects.read'],
  support: ['analytics.support.read', 'support.tickets.read'],
  commercial: ['analytics.commercial.read', 'commercial.invoices.read', 'commercial.payments.read'],
} as const satisfies Record<string, readonly StaffPermission[]>

export type AnalyticsReportKey = keyof typeof REPORT_PERMISSIONS

export function canReadAnalyticsReport(session: StaffSessionView | null, key: AnalyticsReportKey): boolean {
  return REPORT_PERMISSIONS[key].every((permission) => hasPermission(session, permission))
}
