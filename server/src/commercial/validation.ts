import { z } from 'zod'
import { SEARCH_MAX_LENGTH } from '../validation/schemas.ts'
import { AMOUNT_PATTERN, QUANTITY_PATTERN } from './money.ts'
import {
  INVOICE_REQUESTABLE_STATUSES,
  PAYMENT_CREATE_STATUSES,
} from './transitions.ts'
import {
  ACCOUNT_STATUSES,
  CONTRACT_STATUSES,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PROPOSAL_STATUSES,
} from './types.ts'

export const MAX_LINE_ITEMS = 100

const uuid = z.uuid()
const isoDate = z.iso.date()

// Money travels as decimal strings so no binary floating point touches an amount.
const amount = z.string().trim().regex(AMOUNT_PATTERN, 'Use a non-negative amount with at most 2 decimals, e.g. "1250.00".')
const positiveAmount = amount.refine((value) => /[1-9]/.test(value), 'The amount must be greater than zero.')
const quantity = z
  .string()
  .trim()
  .regex(QUANTITY_PATTERN, 'Use a quantity with at most 4 decimals, e.g. "1.5".')
  .refine((value) => /[1-9]/.test(value), 'Quantity must be greater than zero.')

export const currencySchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{3}$/, 'currency must be a 3-letter ISO 4217 code, e.g. "USD".'))

const text = (max: number) => z.string().trim().min(1).max(max)
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined))
const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? value : null))

const lineItem = z
  .object({
    description: text(500),
    quantity,
    unitPrice: amount,
    discount: amount.optional(),
    tax: amount.optional(),
  })
  .strict()

const lineItems = z.array(lineItem).max(MAX_LINE_ITEMS)

function datesOrdered(from: string | null | undefined, to: string | null | undefined) {
  return !from || !to || from <= to
}

/** Card numbers must never be stored. A reference that looks like one is rejected. */
function looksLikeCardNumber(value: string) {
  return /\d{13,19}/.test(value.replace(/[\s-]/g, ''))
}

export const createAccountSchema = z
  .object({
    organizationId: uuid.optional(),
    companyId: uuid.optional(),
    name: text(200),
    billingEmail: z.email().max(320).optional(),
    billingAddress: optionalText(1000),
    currency: currencySchema,
  })
  .strict()

export const patchAccountSchema = z
  .object({
    name: text(200).optional(),
    companyId: uuid.nullable().optional(),
    billingEmail: z.email().max(320).nullable().optional(),
    billingAddress: nullableText(1000),
    currency: currencySchema.optional(),
    status: z.enum(ACCOUNT_STATUSES).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one field to update.' })

export const createProposalSchema = z
  .object({
    accountId: uuid,
    title: text(200),
    validUntil: isoDate.optional(),
    notes: optionalText(5000),
    items: lineItems.default([]),
  })
  .strict()

export const patchProposalSchema = z
  .object({
    title: text(200).optional(),
    validUntil: isoDate.nullable().optional(),
    notes: nullableText(5000),
    items: lineItems.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one field to update.' })

export const proposalStatusSchema = z
  .object({
    status: z.enum(PROPOSAL_STATUSES).exclude(['DRAFT']),
  })
  .strict()

export const createContractSchema = z
  .object({
    accountId: uuid,
    proposalId: uuid.optional(),
    title: text(200),
    effectiveDate: isoDate.optional(),
    startDate: isoDate.optional(),
    endDate: isoDate.optional(),
    notes: optionalText(5000),
  })
  .strict()
  .refine((value) => datesOrdered(value.startDate, value.endDate), {
    message: 'endDate must not be before startDate.',
  })

export const patchContractSchema = z
  .object({
    title: text(200).optional(),
    effectiveDate: isoDate.nullable().optional(),
    startDate: isoDate.nullable().optional(),
    endDate: isoDate.nullable().optional(),
    notes: nullableText(5000),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one field to update.' })

export const contractStatusSchema = z
  .object({
    status: z.enum(CONTRACT_STATUSES).exclude(['DRAFT']),
    signedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict()

export const createInvoiceSchema = z
  .object({
    accountId: uuid,
    contractId: uuid.optional(),
    proposalId: uuid.optional(),
    issueDate: isoDate.optional(),
    dueDate: isoDate.optional(),
    notes: optionalText(5000),
    items: lineItems.optional(),
  })
  .strict()
  .refine((value) => datesOrdered(value.issueDate, value.dueDate), {
    message: 'dueDate must not be before issueDate.',
  })

export const patchInvoiceSchema = z
  .object({
    issueDate: isoDate.nullable().optional(),
    dueDate: isoDate.nullable().optional(),
    notes: nullableText(5000),
    items: lineItems.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one field to update.' })

export const issueInvoiceSchema = z
  .object({
    issueDate: isoDate.optional(),
  })
  .strict()

export const invoiceStatusSchema = z
  .object({
    status: z.enum(INVOICE_REQUESTABLE_STATUSES),
  })
  .strict()

export const createPaymentSchema = z
  .object({
    invoiceId: uuid,
    amount: positiveAmount,
    currency: currencySchema.optional(),
    method: z.enum(PAYMENT_METHODS),
    status: z.enum(PAYMENT_CREATE_STATUSES).default('PENDING'),
    paidAt: z.iso.datetime({ offset: true }).optional(),
    provider: optionalText(80),
    providerReference: optionalText(120).refine((value) => !value || !looksLikeCardNumber(value), {
      message: 'Do not enter card numbers. Use a bank or processor reference instead.',
    }),
  })
  .strict()

export const paymentStatusSchema = z
  .object({
    status: z.enum(PAYMENT_STATUSES).exclude(['PENDING']),
    paidAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict()

const searchText = z
  .string()
  .max(SEARCH_MAX_LENGTH)
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined
    const normalized = value.normalize('NFKC').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim()
    return normalized ? normalized : undefined
  })

const pageFields = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}

export const accountListQuerySchema = z
  .object({
    ...pageFields,
    q: searchText,
    status: z.enum(ACCOUNT_STATUSES).optional(),
    organizationId: uuid.optional(),
    companyId: uuid.optional(),
  })
  .strict()

export const proposalListQuerySchema = z
  .object({
    ...pageFields,
    q: searchText,
    status: z.enum(PROPOSAL_STATUSES).optional(),
    organizationId: uuid.optional(),
    accountId: uuid.optional(),
  })
  .strict()

export const contractListQuerySchema = z
  .object({
    ...pageFields,
    q: searchText,
    status: z.enum(CONTRACT_STATUSES).optional(),
    organizationId: uuid.optional(),
    accountId: uuid.optional(),
  })
  .strict()

export const invoiceListQuerySchema = z
  .object({
    ...pageFields,
    q: searchText,
    status: z.enum(INVOICE_STATUSES).optional(),
    organizationId: uuid.optional(),
    accountId: uuid.optional(),
    contractId: uuid.optional(),
  })
  .strict()

export const paymentListQuerySchema = z
  .object({
    ...pageFields,
    q: searchText,
    status: z.enum(PAYMENT_STATUSES).optional(),
    organizationId: uuid.optional(),
    accountId: uuid.optional(),
    invoiceId: uuid.optional(),
  })
  .strict()

export const summaryQuerySchema = z
  .object({
    organizationId: uuid.optional(),
  })
  .strict()

export const clientListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()

export type CreateAccountInput = z.infer<typeof createAccountSchema>
export type PatchAccountInput = z.infer<typeof patchAccountSchema>
export type CreateProposalInput = z.infer<typeof createProposalSchema>
export type PatchProposalInput = z.infer<typeof patchProposalSchema>
export type CreateContractInput = z.infer<typeof createContractSchema>
export type PatchContractInput = z.infer<typeof patchContractSchema>
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>
export type PatchInvoiceInput = z.infer<typeof patchInvoiceSchema>
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>
export type AccountListQuery = z.infer<typeof accountListQuerySchema>
export type ProposalListQuery = z.infer<typeof proposalListQuerySchema>
export type ContractListQuery = z.infer<typeof contractListQuerySchema>
export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>
export type PaymentListQuery = z.infer<typeof paymentListQuerySchema>
