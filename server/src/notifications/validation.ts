import { z } from 'zod'
import { NOTIFICATION_CATEGORIES } from './types.ts'

export const notificationListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    unread: z.enum(['true', 'false']).optional(),
  })
  .strict()

export const preferencesSchema = z
  .object({
    preferences: z
      .array(z.object({ category: z.enum(NOTIFICATION_CATEGORIES), inApp: z.boolean() }).strict())
      .min(1)
      .max(NOTIFICATION_CATEGORIES.length)
      .refine((items) => new Set(items.map((item) => item.category)).size === items.length, 'Each category may appear once.'),
  })
  .strict()
