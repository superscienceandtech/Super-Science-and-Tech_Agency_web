import type {
  Activity,
  ActivityFeedItem,
  ActivityType,
  Company,
  Contact,
  ContactView,
  Lead,
  LeadView,
  LeadSource,
  LeadStatus,
  Organization,
  OrganizationStatus,
  ProjectInquiry,
} from '../domain/types.ts'

type OrganizationRow = {
  id: string
  created_at: Date
  updated_at: Date
  name: string
  slug: string
  status: OrganizationStatus
  timezone: string
}

type CompanyRow = {
  id: string
  created_at: Date
  updated_at: Date
  organization_id: string | null
  name: string
  website: string | null
  industry: string | null
  size: string | null
  country: string | null
  notes: string | null
}

type ContactRow = {
  id: string
  created_at: Date
  updated_at: Date
  first_name: string
  last_name: string
  email: string
  phone: string | null
  organization_id: string | null
  company_id: string | null
  job_title: string | null
  notes: string | null
}

type LeadRow = {
  id: string
  created_at: Date
  updated_at: Date
  status: LeadStatus
  source: LeadSource
  name: string
  email: string
  phone: string | null
  organization_id: string | null
  company_id: string | null
  contact_id: string | null
  service_interest: string | null
  project_type: string | null
  budget_range: string | null
  timeline: string | null
  summary: string
  qualification_notes: string | null
  owner_id: string | null
}

type InquiryRow = {
  id: string
  created_at: Date
  name: string
  email: string
  phone: string | null
  company_name: string | null
  industry: string | null
  project_type: string
  service_interest: string | null
  budget_range: string | null
  timeline: string | null
  problem: string
  outcome: string | null
  current_system: string | null
  additional: string | null
  source: string
  source_url: string | null
  consent: boolean
  contact_id: string | null
  company_id: string | null
  lead_id: string | null
  organization_id: string | null
}

type ActivityRow = {
  id: string
  created_at: Date
  type: ActivityType
  lead_id: string
  description: string
  created_by: string
  actor_staff_user_id?: string | null
  actor_name?: string | null
}

type ActivityFeedRow = ActivityRow & {
  lead_name: string
  lead_status: LeadStatus
  lead_organization_id: string | null
}

const iso = (value: Date) => value.toISOString()

export function mapOrganization(row: OrganizationRow): Organization {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    name: row.name,
    slug: row.slug,
    status: row.status,
    timezone: row.timezone,
  }
}

export function mapCompany(row: CompanyRow): Company {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    organizationId: row.organization_id,
    name: row.name,
    website: row.website,
    industry: row.industry,
    size: row.size,
    country: row.country,
    notes: row.notes,
  }
}

export function mapContact(row: ContactRow): Contact {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    organizationId: row.organization_id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    companyId: row.company_id,
    jobTitle: row.job_title,
    notes: row.notes,
  }
}

export function mapLead(row: LeadRow): Lead {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    organizationId: row.organization_id,
    status: row.status,
    source: row.source,
    name: row.name,
    email: row.email,
    phone: row.phone,
    companyId: row.company_id,
    contactId: row.contact_id,
    serviceInterest: row.service_interest,
    projectType: row.project_type,
    budgetRange: row.budget_range,
    timeline: row.timeline,
    summary: row.summary,
    qualificationNotes: row.qualification_notes,
    ownerId: row.owner_id,
  }
}

export function mapInquiry(row: InquiryRow): ProjectInquiry {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    name: row.name,
    email: row.email,
    phone: row.phone,
    companyName: row.company_name,
    industry: row.industry,
    projectType: row.project_type,
    serviceInterest: row.service_interest,
    budgetRange: row.budget_range,
    timeline: row.timeline,
    problem: row.problem,
    outcome: row.outcome,
    currentSystem: row.current_system,
    additional: row.additional,
    source: row.source,
    sourceUrl: row.source_url,
    consent: row.consent,
    contactId: row.contact_id,
    companyId: row.company_id,
    leadId: row.lead_id,
    organizationId: row.organization_id,
  }
}

export function mapActivity(row: ActivityRow): Activity {
  const actorName = row.actor_name ?? null
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    type: row.type,
    leadId: row.lead_id,
    description: row.description,
    actorName,
    actorKind: actorName ? 'staff' : row.created_by === 'system' && !row.actor_staff_user_id ? 'system' : 'unknown',
  }
}

export function mapActivityFeedItem(row: ActivityFeedRow): ActivityFeedItem {
  return {
    ...mapActivity(row),
    lead: {
      id: row.lead_id,
      name: row.lead_name,
      status: row.lead_status,
      organizationId: row.lead_organization_id,
    },
  }
}

export function mapLeadView(row: LeadRow & { company_name?: string | null; owner_name?: string | null }): LeadView {
  return {
    ...mapLead(row),
    companyName: row.company_name ?? null,
    ownerName: row.owner_name ?? null,
  }
}

export function mapContactView(row: ContactRow & { company_name?: string | null }): ContactView {
  return {
    ...mapContact(row),
    companyName: row.company_name ?? null,
  }
}
