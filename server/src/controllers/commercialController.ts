import type { Request, Response } from 'express'
import { createAccount, getAccount, listAccounts, updateAccount } from '../commercial/accountService.ts'
import { changeContractStatus, createContract, getContract, listContracts, updateContract } from '../commercial/contractService.ts'
import {
  changeInvoiceStatus,
  createInvoice,
  getInvoice,
  issueInvoice,
  listInvoices,
  updateInvoice,
} from '../commercial/invoiceService.ts'
import { changePaymentStatus, createPayment, getPayment, listPayments } from '../commercial/paymentService.ts'
import { changeProposalStatus, createProposal, getProposal, listProposals, updateProposal } from '../commercial/proposalService.ts'
import { commercialScope } from '../commercial/scope.ts'
import { getCommercialSummary } from '../commercial/summaryService.ts'
import {
  accountListQuerySchema,
  contractListQuerySchema,
  contractStatusSchema,
  createAccountSchema,
  createContractSchema,
  createInvoiceSchema,
  createPaymentSchema,
  createProposalSchema,
  invoiceListQuerySchema,
  invoiceStatusSchema,
  issueInvoiceSchema,
  patchAccountSchema,
  patchContractSchema,
  patchInvoiceSchema,
  patchProposalSchema,
  paymentListQuerySchema,
  paymentStatusSchema,
  proposalListQuerySchema,
  proposalStatusSchema,
  summaryQuerySchema,
} from '../commercial/validation.ts'
import type { Pool } from '../db/pool.ts'
import { forbiddenError } from '../validation/errors.ts'
import { parseOrThrow, parseUuid, QUERY_INVALID } from '../validation/parse.ts'
import { staffActor } from './actor.ts'

function paging(query: { page: number; limit: number }) {
  return { page: query.page, limit: query.limit }
}

function grants(req: Request) {
  if (!req.staffGrants) throw forbiddenError()
  return req.staffGrants
}

export function commercialController(pool: Pool) {
  return {
    summary: async (req: Request, res: Response) => {
      const query = parseOrThrow(summaryQuerySchema, req.query, QUERY_INVALID)
      res.json({ data: await getCommercialSummary(pool, commercialScope(req), query.organizationId, grants(req)) })
    },

    listAccounts: async (req: Request, res: Response) => {
      const { page, limit, ...filters } = parseOrThrow(accountListQuerySchema, req.query, QUERY_INVALID)
      res.json(await listAccounts(pool, commercialScope(req), filters, paging({ page, limit })))
    },
    getAccount: async (req: Request, res: Response) => {
      res.json({ data: await getAccount(pool, commercialScope(req), parseUuid(req.params.id, 'id')) })
    },
    createAccount: async (req: Request, res: Response) => {
      const input = parseOrThrow(createAccountSchema, req.body)
      res.status(201).json({ data: await createAccount(pool, commercialScope(req), input, staffActor(req)) })
    },
    updateAccount: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(patchAccountSchema, req.body)
      res.json({ data: await updateAccount(pool, commercialScope(req), id, input, staffActor(req)) })
    },

    listProposals: async (req: Request, res: Response) => {
      const { page, limit, ...filters } = parseOrThrow(proposalListQuerySchema, req.query, QUERY_INVALID)
      res.json(await listProposals(pool, commercialScope(req), filters, paging({ page, limit })))
    },
    getProposal: async (req: Request, res: Response) => {
      res.json({ data: await getProposal(pool, commercialScope(req), parseUuid(req.params.id, 'id')) })
    },
    createProposal: async (req: Request, res: Response) => {
      const input = parseOrThrow(createProposalSchema, req.body)
      res.status(201).json({ data: await createProposal(pool, commercialScope(req), input, staffActor(req)) })
    },
    updateProposal: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(patchProposalSchema, req.body)
      res.json({ data: await updateProposal(pool, commercialScope(req), id, input, staffActor(req)) })
    },
    proposalStatus: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(proposalStatusSchema, req.body)
      res.json({
        data: await changeProposalStatus(pool, commercialScope(req), id, input.status, grants(req), staffActor(req)),
      })
    },

    listContracts: async (req: Request, res: Response) => {
      const { page, limit, ...filters } = parseOrThrow(contractListQuerySchema, req.query, QUERY_INVALID)
      res.json(await listContracts(pool, commercialScope(req), filters, paging({ page, limit })))
    },
    getContract: async (req: Request, res: Response) => {
      res.json({ data: await getContract(pool, commercialScope(req), parseUuid(req.params.id, 'id')) })
    },
    createContract: async (req: Request, res: Response) => {
      const input = parseOrThrow(createContractSchema, req.body)
      res.status(201).json({ data: await createContract(pool, commercialScope(req), input, staffActor(req)) })
    },
    updateContract: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(patchContractSchema, req.body)
      res.json({ data: await updateContract(pool, commercialScope(req), id, input, staffActor(req)) })
    },
    contractStatus: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(contractStatusSchema, req.body)
      res.json({ data: await changeContractStatus(pool, commercialScope(req), id, input, staffActor(req)) })
    },

    listInvoices: async (req: Request, res: Response) => {
      const { page, limit, ...filters } = parseOrThrow(invoiceListQuerySchema, req.query, QUERY_INVALID)
      res.json(await listInvoices(pool, commercialScope(req), filters, paging({ page, limit })))
    },
    getInvoice: async (req: Request, res: Response) => {
      res.json({ data: await getInvoice(pool, commercialScope(req), parseUuid(req.params.id, 'id')) })
    },
    createInvoice: async (req: Request, res: Response) => {
      const input = parseOrThrow(createInvoiceSchema, req.body)
      res.status(201).json({ data: await createInvoice(pool, commercialScope(req), input, staffActor(req)) })
    },
    updateInvoice: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(patchInvoiceSchema, req.body)
      res.json({ data: await updateInvoice(pool, commercialScope(req), id, input, staffActor(req)) })
    },
    issueInvoice: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(issueInvoiceSchema, req.body ?? {})
      res.json({ data: await issueInvoice(pool, commercialScope(req), id, input, staffActor(req)) })
    },
    invoiceStatus: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(invoiceStatusSchema, req.body)
      res.json({ data: await changeInvoiceStatus(pool, commercialScope(req), id, input.status, staffActor(req)) })
    },

    listPayments: async (req: Request, res: Response) => {
      const { page, limit, ...filters } = parseOrThrow(paymentListQuerySchema, req.query, QUERY_INVALID)
      res.json(await listPayments(pool, commercialScope(req), filters, paging({ page, limit })))
    },
    getPayment: async (req: Request, res: Response) => {
      res.json({ data: await getPayment(pool, commercialScope(req), parseUuid(req.params.id, 'id')) })
    },
    createPayment: async (req: Request, res: Response) => {
      const input = parseOrThrow(createPaymentSchema, req.body)
      res.status(201).json({ data: await createPayment(pool, commercialScope(req), input, staffActor(req)) })
    },
    paymentStatus: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(paymentStatusSchema, req.body)
      res.json({ data: await changePaymentStatus(pool, commercialScope(req), id, input, staffActor(req)) })
    },
  }
}
