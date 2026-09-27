import { z } from 'zod'
import { SEARCH_MAX_LENGTH } from '../validation/schemas.ts'
import { CLIENT_TICKET_PRIORITIES, TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES } from './types.ts'

export const SUBJECT_MAX = 200
export const MESSAGE_MAX = 10_000

const uuid = z.uuid()
const subject = z.string().trim().min(1, 'Enter a subject.').max(SUBJECT_MAX)
const body = z.string().trim().min(1, 'Enter a message.').max(MESSAGE_MAX)

const searchText = z
  .string()
  .max(SEARCH_MAX_LENGTH)
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined
    const normalized = value.normalize('NFKC').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim()
    return normalized ? normalized : undefined
  })

const pageFields = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}

export const staffCreateTicketSchema = z
  .object({
    organizationId: uuid.optional(),
    subject,
    category: z.enum(TICKET_CATEGORIES),
    priority: z.enum(TICKET_PRIORITIES).default('NORMAL'),
    message: body,
  })
  .strict()

export const clientCreateTicketSchema = z
  .object({
    subject,
    category: z.enum(TICKET_CATEGORIES),
    priority: z.enum(CLIENT_TICKET_PRIORITIES).default('NORMAL'),
    message: body,
  })
  .strict()

export const replySchema = z.object({ body }).strict()

export const statusSchema = z.object({ status: z.enum(TICKET_STATUSES) }).strict()

export const prioritySchema = z.object({ priority: z.enum(TICKET_PRIORITIES) }).strict()

export const categorySchema = z.object({ category: z.enum(TICKET_CATEGORIES) }).strict()

export const assignmentSchema = z.object({ assigneeId: uuid.nullable() }).strict()

export const staffTicketListQuerySchema = z
  .object({
    ...pageFields,
    q: searchText,
    status: z.enum(TICKET_STATUSES).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    category: z.enum(TICKET_CATEGORIES).optional(),
    assignee: z.union([z.literal('me'), z.literal('unassigned'), uuid]).optional(),
    organizationId: uuid.optional(),
  })
  .strict()

export const clientTicketListQuerySchema = z
  .object({
    ...pageFields,
    status: z.enum(TICKET_STATUSES).optional(),
  })
  .strict()

export const messageListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .strict()

export type StaffCreateTicketInput = z.infer<typeof staffCreateTicketSchema>
export type ClientCreateTicketInput = z.infer<typeof clientCreateTicketSchema>
export type StaffTicketListQuery = z.infer<typeof staffTicketListQuerySchema>
