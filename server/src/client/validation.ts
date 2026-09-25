import { z } from 'zod'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../auth/password.ts'
import { CLIENT_ROLE_KEYS } from './roles.ts'

export const clientLoginSchema = z
  .object({
    email: z.email().max(320),
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  })
  .strict()

export const createClientUserSchema = z
  .object({
    email: z.email().max(320),
    password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
    name: z.string().trim().min(1).max(120),
    organizationId: z.uuid(),
    roleKey: z.enum(CLIENT_ROLE_KEYS).default('CLIENT_VIEWER'),
  })
  .strict()

export const selectClientOrganizationSchema = z
  .object({
    organizationId: z.uuid(),
  })
  .strict()

export type ClientLoginInput = z.infer<typeof clientLoginSchema>
export type CreateClientUserInput = z.infer<typeof createClientUserSchema>
export type SelectClientOrganizationInput = z.infer<typeof selectClientOrganizationSchema>
