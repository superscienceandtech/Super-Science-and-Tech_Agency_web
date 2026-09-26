import type { Request } from 'express'
import type { StaffActor } from '../audit/staffAudit.ts'
import { unauthorizedError } from '../validation/errors.ts'

export function staffActor(req: Request): StaffActor {
  if (!req.staff) throw unauthorizedError()
  return { staffUserId: req.staff.id, requestId: req.requestId }
}
