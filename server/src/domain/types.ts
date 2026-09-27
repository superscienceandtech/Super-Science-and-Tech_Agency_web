export const LEAD_STATUSES = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'DISCOVERY',
  'PROPOSAL',
  'WON',
  'LOST',
] as const

export type LeadStatus = (typeof LEAD_STATUSES)[number]

export const CLOSED_LEAD_STATUSES: readonly LeadStatus[] = ['WON', 'LOST']

export const LEAD_SOURCES = ['website', 'email', 'referral', 'other'] as const
export type LeadSource = (typeof LEAD_SOURCES)[number]

export const ACTIVITY_TYPES = ['NOTE', 'EMAIL', 'CALL', 'MEETING', 'STATUS_CHANGE'] as const
export type ActivityType = (typeof ACTIVITY_TYPES)[number]

export const PROJECT_TYPES = [
  'Software',
  'AI',
  'SaaS',
  'Automation',
  'Cybersecurity',
  'Research',
  'Consulting',
  'Other',
] as const

export type ProjectType = (typeof PROJECT_TYPES)[number]

export type OrganizationStatus = 'ACTIVE' | 'DISABLED'

export type Organization = {
  id: string
  createdAt: string
  updatedAt: string
  name: string
  slug: string
  status: OrganizationStatus
  /** IANA timezone for calendar-day analytics periods. Defaults to UTC. */
  timezone: string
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
}

export type Lead = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string | null
  status: LeadStatus
  source: LeadSource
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
}

export type ProjectInquiry = {
  id: string
  createdAt: string
  name: string
  email: string
  phone: string | null
  companyName: string | null
  industry: string | null
  projectType: string
  serviceInterest: string | null
  budgetRange: string | null
  timeline: string | null
  problem: string
  outcome: string | null
  currentSystem: string | null
  additional: string | null
  source: string
  sourceUrl: string | null
  consent: boolean
  contactId: string | null
  companyId: string | null
  leadId: string | null
  organizationId: string | null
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

export type LeadView = Lead & {
  companyName: string | null
  ownerName: string | null
}

export type ContactView = Contact & {
  companyName: string | null
}

export type AssignableStaff = {
  id: string
  displayName: string
}

export function isClosedStatus(status: LeadStatus): boolean {
  return CLOSED_LEAD_STATUSES.includes(status)
}

export function splitPersonName(name: string): { firstName: string; lastName: string } {
  const trimmed = name.trim()
  const space = trimmed.indexOf(' ')
  if (space === -1) return { firstName: trimmed, lastName: '' }
  return { firstName: trimmed.slice(0, space), lastName: trimmed.slice(space + 1).trim() }
}
