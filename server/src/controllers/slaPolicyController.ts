import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import { getOrganizationById } from '../repositories/organizationRepository.ts'
import { getSlaPolicy, policyView, saveSlaPolicy, slaPolicyInputSchema, slaPolicyQuerySchema } from '../support/slaPolicy.ts'
import { validationError } from '../validation/errors.ts'
import { parseOrThrow, QUERY_INVALID } from '../validation/parse.ts'
import { staffActor } from './actor.ts'

/** SLA policies belong to one organization; the caller must hold an ACTIVE membership in it. */
function requireMember(req: Request, organizationId: string) {
  if (!(req.staffOrganizationIds ?? []).includes(organizationId)) {
    throw validationError('organizationId is not in your authorized scope.')
  }
}

export function slaPolicyController(pool: Pool) {
  const view = async (organizationId: string, req: Request) => {
    const [organization, policy] = await Promise.all([getOrganizationById(pool, organizationId), getSlaPolicy(pool, organizationId)])
    return {
      organization: organization ? { name: organization.name, slug: organization.slug, timezone: organization.timezone } : null,
      policy: policy ? policyView(policy) : null,
      canManage: req.staffGrants?.permissions.includes('support.sla.manage') ?? false,
    }
  }
  return {
    get: async (req: Request, res: Response) => {
      const { organizationId } = parseOrThrow(slaPolicyQuerySchema, req.query, QUERY_INVALID)
      requireMember(req, organizationId)
      res.json({ data: await view(organizationId, req) })
    },
    save: async (req: Request, res: Response) => {
      const input = parseOrThrow(slaPolicyInputSchema, req.body)
      requireMember(req, input.organizationId)
      await saveSlaPolicy(pool, input, staffActor(req))
      res.json({ data: await view(input.organizationId, req) })
    },
  }
}
