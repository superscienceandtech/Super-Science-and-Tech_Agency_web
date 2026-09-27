import { z } from 'zod'
import { DATE_PRESETS } from './dateRange.ts'

const day = z.string().max(10).optional()

const rangeFields = {
  preset: z.enum(DATE_PRESETS).optional(),
  from: day,
  to: day,
}

/** Staff may narrow to one of their organizations, or to the CRM unassigned intake pool. */
export const staffAnalyticsQuerySchema = z
  .object({
    ...rangeFields,
    organizationId: z.union([z.literal('unassigned'), z.uuid()]).optional(),
  })
  .strict()

/** Clients always see their active organization; the query cannot name another one. */
export const clientAnalyticsQuerySchema = z.object(rangeFields).strict()

export const REPORT_KEYS = ['crm', 'projects', 'support', 'commercial', 'organizations'] as const
export type ReportKey = (typeof REPORT_KEYS)[number]

export function isReportKey(value: unknown): value is ReportKey {
  return typeof value === 'string' && (REPORT_KEYS as readonly string[]).includes(value)
}

export type StaffAnalyticsQuery = z.infer<typeof staffAnalyticsQuerySchema>
export type ClientAnalyticsQuery = z.infer<typeof clientAnalyticsQuerySchema>
