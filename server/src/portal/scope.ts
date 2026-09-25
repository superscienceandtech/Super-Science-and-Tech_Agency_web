import type { Request } from 'express'
import { forbiddenError, unauthorizedError } from '../validation/errors.ts'

export function requireClientOrganizationScope(req: Request): { clientUserId: string; organizationId: string } {
  if (!req.client) throw unauthorizedError()
  if (!req.clientActiveOrganizationId) throw forbiddenError()
  return { clientUserId: req.client.id, organizationId: req.clientActiveOrganizationId }
}
