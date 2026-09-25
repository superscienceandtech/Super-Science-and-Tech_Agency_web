import { z } from 'zod'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password.ts'
import { ROLE_KEYS } from './roles.ts'

export const loginSchema = z
  .object({
    email: z.email().max(320),
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  })
  .strict()

export const createStaffUserSchema = z
  .object({
    email: z.email().max(320),
    password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
    displayName: z.string().trim().min(1).max(120),
  })
  .strict()

export const assignRoleSchema = z
  .object({
    staffUserId: z.uuid(),
    roleKey: z.enum(ROLE_KEYS),
  })
  .strict()

export const staffListQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
  })
  .strict()

export const staffStatusSchema = z
  .object({
    status: z.enum(['ACTIVE', 'DISABLED']),
  })
  .strict()

export type LoginInput = z.infer<typeof loginSchema>
export type CreateStaffUserInput = z.infer<typeof createStaffUserSchema>
export type AssignRoleInput = z.infer<typeof assignRoleSchema>
export type StaffListQuery = z.infer<typeof staffListQuerySchema>
export type StaffStatusInput = z.infer<typeof staffStatusSchema>
