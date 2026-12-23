import type { Request, Response } from 'express'
import {
  getClientCommercialSummary,
  getClientContract,
  getClientInvoice,
  getClientPayment,
  getClientProposal,
  listClientContracts,
  listClientInvoices,
  listClientPayments,
  listClientProposals,
  parseDocumentNumber,
} from '../commercial/clientService.ts'
import { clientListQuerySchema } from '../commercial/validation.ts'
import type { Pool } from '../db/pool.ts'
import { emptyQuerySchema } from '../portal/validation.ts'
import { requireClientOrganizationScope } from '../portal/scope.ts'
import { parseOrThrow, QUERY_INVALID } from '../validation/parse.ts'

export function clientCommercialController(pool: Pool) {
  const list =
    (load: (pool: Pool, organizationId: string, page: { page: number; limit: number }) => Promise<unknown>) =>
    async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const query = parseOrThrow(clientListQuerySchema, req.query, QUERY_INVALID)
      res.json(await load(pool, scope.organizationId, query))
    }

  return {
    summary: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      parseOrThrow(emptyQuerySchema, req.query, QUERY_INVALID)
      res.json({ data: await getClientCommercialSummary(pool, scope.organizationId, req.clientGrants?.permissions ?? []) })
    },
    listProposals: list(listClientProposals),
    getProposal: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const number = parseDocumentNumber('PROPOSAL', req.params.number)
      res.json({ data: await getClientProposal(pool, scope.organizationId, number) })
    },
    listContracts: list(listClientContracts),
    getContract: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const number = parseDocumentNumber('CONTRACT', req.params.number)
      res.json({ data: await getClientContract(pool, scope.organizationId, number) })
    },
    listInvoices: list(listClientInvoices),
    getInvoice: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const number = parseDocumentNumber('INVOICE', req.params.number)
      res.json({ data: await getClientInvoice(pool, scope.organizationId, number) })
    },
    listPayments: list(listClientPayments),
    getPayment: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const number = parseDocumentNumber('PAYMENT', req.params.number)
      res.json({ data: await getClientPayment(pool, scope.organizationId, number) })
    },
  }
}
