import type { z } from 'zod'
import { validationError } from './errors.ts'

export function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  throw validationError(
    'The request body is invalid.',
    result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  )
}

export function parseUuid(value: string | string[] | undefined, label: string): string {
  const raw = Array.isArray(value) ? value[0] : value
  if (!raw) throw validationError(`${label} is required.`)
  const result = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.exec(raw)
  if (!result) throw validationError(`${label} must be a UUID.`)
  return raw
}
