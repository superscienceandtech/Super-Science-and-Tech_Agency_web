export type StaffPermission =
  | 'crm.leads.read'
  | 'crm.leads.create'
  | 'crm.leads.update'
  | 'crm.leads.assign'
  | 'crm.companies.read'
  | 'crm.companies.create'
  | 'crm.contacts.read'
  | 'crm.contacts.create'
  | 'crm.activities.read'
  | 'crm.activities.create'
  | 'staff.users.read'
  | 'staff.users.manage'
  | 'commercial.accounts.read'
  | 'commercial.accounts.create'
  | 'commercial.accounts.update'
  | 'commercial.proposals.read'
  | 'commercial.proposals.create'
  | 'commercial.proposals.update'
  | 'commercial.proposals.send'
  | 'commercial.contracts.read'
  | 'commercial.contracts.create'
  | 'commercial.contracts.update'
  | 'commercial.invoices.read'
  | 'commercial.invoices.create'
  | 'commercial.invoices.update'
  | 'commercial.invoices.issue'
  | 'commercial.payments.read'
  | 'commercial.payments.create'
  | 'support.tickets.read'
  | 'support.tickets.create'
  | 'support.tickets.update'
  | 'support.tickets.assign'
  | 'support.tickets.reply'
  | 'support.sla.manage'
  | 'analytics.dashboard.read'
  | 'analytics.crm.read'
  | 'analytics.projects.read'
  | 'analytics.support.read'
  | 'analytics.commercial.read'
  | 'analytics.staff.read'

export type StaffRole = 'ADMIN' | 'MANAGER' | 'SALES' | 'STAFF' | 'VIEWER'

export type LeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'DISCOVERY' | 'PROPOSAL' | 'WON' | 'LOST'

export type ActivityType = 'NOTE' | 'EMAIL' | 'CALL' | 'MEETING' | 'STATUS_CHANGE'

export type StaffOrganization = {
  id: string
  name: string
  slug: string
  status?: 'ACTIVE' | 'DISABLED'
}

export type StaffSessionView = {
  id: string
  email: string
  displayName: string
  status: 'ACTIVE' | 'DISABLED'
  roles: StaffRole[]
  permissions: StaffPermission[]
  organizations: StaffOrganization[]
}

export type Lead = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string | null
  status: LeadStatus
  source: string
  name: string
  email: string
  phone: string | null
  companyId: string | null
  contactId: string | null
  serviceInterest: string | null
  projectType: string | null
  budgetRange: string | null
  timeline: string | null
  summary: string
  qualificationNotes: string | null
  ownerId: string | null
  ownerName: string | null
  companyName: string | null
}

export type Company = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string | null
  name: string
  website: string | null
  industry: string | null
  size: string | null
  country: string | null
  notes: string | null
}

export type Contact = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string | null
  firstName: string
  lastName: string
  email: string
  phone: string | null
  companyId: string | null
  jobTitle: string | null
  notes: string | null
  companyName: string | null
}

export type ActivityActorKind = 'staff' | 'system' | 'unknown'

export type Activity = {
  id: string
  createdAt: string
  type: ActivityType
  leadId: string
  description: string
  actorName: string | null
  actorKind: ActivityActorKind
}

export type ActivityFeedItem = Activity & {
  lead: { id: string; name: string; status: LeadStatus; organizationId: string | null }
}

export type StaffMembership = {
  organizationId: string
  name: string
  slug: string
  status: 'ACTIVE' | 'DISABLED'
  accessible: boolean
}

export type AssignableStaff = {
  id: string
  displayName: string
}

export type DashboardSummary = {
  organizationId: string | null
  leads: {
    total: number
    byStatus: Record<LeadStatus, number>
    assigned: number
    unassigned: number
    mine: number
  }
  companies: number | null
  contacts: number | null
  recentLeads: Lead[]
  recentActivities: ActivityFeedItem[] | null
}

export type StaffDirectoryEntry = {
  id: string
  email: string
  displayName: string
  status: 'ACTIVE' | 'DISABLED'
  createdAt: string
  updatedAt: string
  lastLoginAt: string | null
  roles: StaffRole[]
  permissions?: StaffPermission[]
  organizations?: StaffMembership[]
}

export type PageMeta = {
  page: number
  limit: number
  total: number
}

export type Paged<T> = {
  data: T[]
  meta: PageMeta
}

export type ApiErrorBody = {
  error?: { code?: string; message?: string }
}
