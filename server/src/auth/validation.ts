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

export type LoginInput = z.infer<typeof loginSchema>
export type CreateStaffUserInput = z.infer<typeof createStaffUserSchema>
export type AssignRoleInput = z.infer<typeof assignRoleSchema>
