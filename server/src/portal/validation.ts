import { z } from 'zod'
import { DOCUMENT_VISIBILITIES, PROJECT_STATUSES } from './types.ts'

export const portalListQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
  })
  .strict()

export const documentListQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    projectId: z.uuid().optional(),
  })
  .strict()

export const createConversationSchema = z
  .object({
    subject: z.string().trim().min(1).max(200),
  })
  .strict()

export const createMessageSchema = z
  .object({
    body: z.string().trim().min(1).max(10_000),
  })
  .strict()

export const createProjectInputSchema = z
  .object({
    organizationId: z.uuid(),
    name: z.string().trim().min(1).max(200),
    slug: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(10_000).optional().default(''),
    status: z.enum(PROJECT_STATUSES).optional().default('PLANNED'),
  })
  .strict()

export const storeDocumentInputSchema = z
  .object({
    organizationId: z.uuid(),
    projectId: z.uuid().optional(),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(10_000).optional(),
    visibility: z.enum(DOCUMENT_VISIBILITIES).optional(),
    filename: z.string().trim().min(1).max(240),
  })
  .strict()

export const emptyQuerySchema = z.object({}).strict()

export type PortalListQuery = z.infer<typeof portalListQuerySchema>
export type DocumentListQuery = z.infer<typeof documentListQuerySchema>
export type CreateConversationInput = z.infer<typeof createConversationSchema>
export type CreateMessageInput = z.infer<typeof createMessageSchema>
