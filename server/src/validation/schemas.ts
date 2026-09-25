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
  })
  .strict()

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
    ownerId: uuidSchema.optional(),
    organizationId: uuidSchema.optional(),
  })
  .strict()

export const patchLeadSchema = z
  .object({
    status: z.enum(LEAD_STATUSES).optional(),
    qualificationNotes: optionalText(5000),
    ownerId: uuidSchema.nullable().optional(),
    summary: z.string().trim().min(1).max(20_000).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one field to update.' })

export const createActivitySchema = z
  .object({
    type: z.enum(ACTIVITY_TYPES),
    description: z.string().trim().min(1).max(10_000),
    createdBy: optionalText(200),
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
