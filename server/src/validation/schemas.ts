import { z } from 'zod'
import { ACTIVITY_TYPES, LEAD_SOURCES, LEAD_STATUSES, PROJECT_TYPES } from '../domain/types.ts'

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined))

const httpUrl = z
  .string()
  .max(2000)
  .refine((value) => {
    try {
      const parsed = new URL(value)
      return parsed.protocol === 'http:' || parsed.protocol === 'https:'
    } catch {
      return false
    }
  }, 'sourceUrl must be an http or https URL')

export const uuidSchema = z.uuid()

export const projectInquirySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    email: z.email().max(320),
    company: optionalText(200),
    phone: optionalText(40),
    projectType: z.enum(PROJECT_TYPES),
    industry: optionalText(200),
    timeline: optionalText(200),
    problem: z.string().trim().min(1).max(20_000),
    outcome: optionalText(5000),
    currentSystem: optionalText(5000),
    capabilities: optionalText(2000),
    budget: optionalText(200),
    additional: optionalText(5000),
    consent: z.literal(true),
    source: z.enum(LEAD_SOURCES).default('website'),
    sourceUrl: httpUrl.optional(),
    website: z.string().max(500).optional().default(''),
    formStartedAt: z.number().int().positive().optional(),
  })
  .strict()

export const createOrganizationSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    slug: optionalText(80),
    timezone: z.string().max(64).optional(),
  })
  .strict()

export const organizationTimezoneSchema = z.object({ timezone: z.string().max(64) }).strict()

export const assignOrganizationSchema = z
  .object({
    organizationId: uuidSchema,
  })
  .strict()

export const createCompanySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    website: optionalText(500),
    industry: optionalText(200),
    size: optionalText(80),
    country: optionalText(80),
    notes: optionalText(5000),
    organizationId: uuidSchema.optional(),
  })
  .strict()

export const createContactSchema = z
  .object({
    firstName: z.string().trim().min(1).max(120),
    lastName: z.string().trim().max(120).optional().default(''),
    email: z.email().max(320),
    phone: optionalText(40),
    companyId: uuidSchema.optional(),
    jobTitle: optionalText(200),
    notes: optionalText(5000),
    organizationId: uuidSchema.optional(),
  })
  .strict()

export const createLeadSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    email: z.email().max(320),
    phone: optionalText(40),
    source: z.enum(LEAD_SOURCES).default('other'),
    status: z.enum(LEAD_STATUSES).default('NEW'),
    companyId: uuidSchema.optional(),
    contactId: uuidSchema.optional(),
    serviceInterest: optionalText(2000),
    projectType: z.enum(PROJECT_TYPES).optional(),
    budgetRange: optionalText(200),
    timeline: optionalText(200),
    summary: z.string().trim().min(1).max(20_000),
    qualificationNotes: optionalText(5000),
    organizationId: uuidSchema.optional(),
  })
  .strict()

export const patchLeadSchema = z
  .object({
    status: z.enum(LEAD_STATUSES).optional(),
    qualificationNotes: optionalText(5000),
    summary: z.string().trim().min(1).max(20_000).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one field to update.' })

export const assignLeadSchema = z
  .object({
    ownerId: uuidSchema.nullable(),
  })
  .strict()

export const createActivitySchema = z
  .object({
    type: z.enum(ACTIVITY_TYPES),
    description: z.string().trim().min(1).max(10_000),
  })
  .strict()

export const SEARCH_MAX_LENGTH = 100

const searchText = z
  .string()
  .max(SEARCH_MAX_LENGTH)
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined
    const normalized = value
      .normalize('NFKC')
      .replace(/\p{Cc}/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    return normalized ? normalized : undefined
  })

const pageFields = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}

const organizationFilter = z.union([z.literal('unassigned'), uuidSchema]).optional()
const isoDate = z.iso.date().optional()

function dateOrder(value: { from?: string; to?: string }) {
  return !value.from || !value.to || value.from <= value.to
}

export const leadListQuerySchema = z
  .object({
    ...pageFields,
    q: searchText,
    status: z.enum(LEAD_STATUSES).optional(),
    owner: z.union([z.literal('unassigned'), z.literal('me'), uuidSchema]).optional(),
    organizationId: organizationFilter,
    companyId: uuidSchema.optional(),
    contactId: uuidSchema.optional(),
    createdFrom: isoDate,
    createdTo: isoDate,
  })
  .strict()
  .refine((value) => dateOrder({ from: value.createdFrom, to: value.createdTo }), {
    message: 'createdFrom must not be after createdTo.',
  })

export const companyListQuerySchema = z
  .object({
    ...pageFields,
    q: searchText,
    organizationId: organizationFilter,
    createdFrom: isoDate,
    createdTo: isoDate,
  })
  .strict()
  .refine((value) => dateOrder({ from: value.createdFrom, to: value.createdTo }), {
    message: 'createdFrom must not be after createdTo.',
  })

export const contactListQuerySchema = z
  .object({
    ...pageFields,
    q: searchText,
    organizationId: organizationFilter,
    companyId: uuidSchema.optional(),
  })
  .strict()

export const activityListQuerySchema = z
  .object({
    ...pageFields,
    leadId: uuidSchema.optional(),
    type: z.enum(ACTIVITY_TYPES).optional(),
    organizationId: organizationFilter,
    from: isoDate,
    to: isoDate,
  })
  .strict()
  .refine((value) => dateOrder(value), { message: 'from must not be after to.' })

export const dashboardQuerySchema = z
  .object({
    organizationId: organizationFilter,
  })
  .strict()

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>
export type AssignOrganizationInput = z.infer<typeof assignOrganizationSchema>
export type ProjectInquiryInput = z.infer<typeof projectInquirySchema>
export type CreateCompanyInput = z.infer<typeof createCompanySchema>
export type CreateContactInput = z.infer<typeof createContactSchema>
export type CreateLeadInput = z.infer<typeof createLeadSchema>
export type PatchLeadInput = z.infer<typeof patchLeadSchema>
export type CreateActivityInput = z.infer<typeof createActivitySchema>
export type AssignLeadInput = z.infer<typeof assignLeadSchema>
export type LeadListQuery = z.infer<typeof leadListQuerySchema>
export type CompanyListQuery = z.infer<typeof companyListQuerySchema>
export type ContactListQuery = z.infer<typeof contactListQuerySchema>
export type ActivityListQuery = z.infer<typeof activityListQuerySchema>
