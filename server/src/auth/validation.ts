import { z } from 'zod'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password.ts'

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

export type LoginInput = z.infer<typeof loginSchema>
export type CreateStaffUserInput = z.infer<typeof createStaffUserSchema>
