# Commercial operations (P12)

P12 adds a commercial record-keeping layer: commercial accounts, proposals, contracts, invoices
and payment records. It is a foundation, not an accounting system.

**P12 payment records are NOT payment processing.** No payment provider is integrated, nothing
is charged, captured, refunded or transferred, and no card or bank data is collected or stored.
A payment row records that money moved (or is expected to move) somewhere else.

## Tenancy

- **Organization** is the tenant boundary. Every commercial row carries `organization_id`.
- **Company** stays a CRM record. A commercial account may link to a company, but only one in the
  same organization (composite FK `(company_id, organization_id)` → `companies (id, organization_id)`).
- There is no "unassigned" pool for commercial records. Staff see only organizations where they have
  an ACTIVE membership in an ACTIVE organization. ADMIN does not imply every organization.
- The server derives the organization from the account (or from the caller's single membership when
  creating an account). A browser-supplied `organizationId` is only a filter and never widens scope.

## Entities (migration `010_commercial_operations.sql`)

| Table | Purpose |
| --- | --- |
| `commercial_accounts` | Billing account per organization with one explicit ISO 4217 currency. |
| `proposals`, `proposal_items` | Priced offers. Totals are computed by the server. |
| `contracts` | Agreement status tracking, optionally linked to an accepted proposal. |
| `invoices`, `invoice_items` | Billable documents with a derived paid amount and balance. |
| `payments` | Records of payments against an issued invoice. |
| `commercial_number_sequences` | One row per document kind for gapless, transactional numbering. |

Schema rules: UUID primary keys, `timestamptz` timestamps, `updated_at` triggers, `ON DELETE RESTRICT`
on every financial foreign key (no cascades), CHECK constraints for statuses, methods, currency format,
date order and money arithmetic, and indexes on `(organization_id, created_at DESC, id DESC)`,
account and status.

Document foreign keys include the organization and currency, so a proposal, invoice or payment cannot
point at an account, contract, proposal or invoice from another organization or in another currency.
Changing an account's currency is refused (409) once any priced document exists; the FK enforces it too.

## Money

- Every amount is `NUMERIC(18,2)`; quantities are `NUMERIC(12,4)`. No `real`/`double` columns.
- The API accepts and returns amounts as decimal strings (`"1250.00"`). JSON numbers are rejected.
- The server prices every line with scaled BigInt arithmetic: `line_total = round(qty × unit_price, 2) − discount + tax`,
  rounding half away from zero, the same as PostgreSQL `round(numeric, 2)`. Document totals are sums of lines.
- Browser-supplied totals (`total`, `lineTotal`, …) are rejected by strict schemas and never read.
- CHECK constraints repeat the arithmetic in the database (`total = subtotal − discount + tax`,
  `amount_due = total − amount_paid`, line totals), so an inconsistent row cannot be written.
- Amounts are always shown with their currency. Summaries group by currency and never add
  currencies together. There is no FX conversion and no exchange-rate service.

## Numbering

`nextDocumentNumber(client, kind)` runs `UPDATE commercial_number_sequences SET next_value = next_value + 1 … RETURNING`
inside the creating transaction. The row lock serializes concurrent creators, and a rolled-back
transaction releases its number, so numbers are unique and gapless (`PROP-000001`, `CON-000001`,
`INV-000001`, `PAY-000001`). Tests cover concurrent creation and rollback.

## State machines

Transitions are centralized in `server/src/commercial/transitions.ts`; anything else returns 409.

- Proposal: DRAFT → SENT | CANCELLED; SENT → VIEWED | EXPIRED | CANCELLED; VIEWED → ACCEPTED | REJECTED.
  Sending requires at least one line, a `valid_until` not in the past and an ACTIVE account.
  Terms and prices are editable only in DRAFT; internal notes stay editable.
- Contract: DRAFT → PENDING_SIGNATURE | CANCELLED; PENDING_SIGNATURE → ACTIVE | CANCELLED; ACTIVE → EXPIRED | TERMINATED.
  ACTIVE records `signed_at` (not in the future). There is no e-signature and no legal claim.
- Invoice: DRAFT → ISSUED (issue endpoint only) | VOID | CANCELLED; ISSUED → OVERDUE | VOID; OVERDUE → VOID.
  PARTIALLY_PAID and PAID are derived from payments and cannot be requested. Issuing requires lines,
  a positive total, a due date on or after the issue date and an ACTIVE account. OVERDUE requires the
  due date to have passed. VOID after issue requires no succeeded or pending payments.
- Payment: created as PENDING or SUCCEEDED; PENDING → SUCCEEDED | FAILED | CANCELLED; SUCCEEDED → REFUNDED.

## Invoice balance

`amount_paid` is the sum of SUCCEEDED payments; `amount_due = total − amount_paid`. Creating a payment
or changing its status locks the invoice row (`FOR UPDATE`) first, then the payment, re-checks the
balance, and recomputes the invoice status (ISSUED / PARTIALLY_PAID / PAID, or OVERDUE for an unpaid
overdue invoice). A payment larger than the balance is refused with 409. A refund moves the balance
back. Five concurrent 40.00 payments against a 100.00 invoice produce exactly two successes.

## Client visibility

Clients see documents only after they are shared: proposals once sent, contracts once sent for
signature, invoices once issued, and payments only on issued invoices. Drafts are never visible.
Client DTOs are separate from staff DTOs and identify documents by number only.

## Audit

Every commercial write records a staff audit event in the same transaction as the change, so a
failed write leaves no audit row and a failed audit write rolls the change back. Events:
`COMMERCIAL_ACCOUNT_CREATED/UPDATED`, `PROPOSAL_CREATED/UPDATED/SENT/ACCEPTED/REJECTED`,
`CONTRACT_CREATED/UPDATED/ACTIVATED`, `INVOICE_CREATED/UPDATED/ISSUED/VOIDED`,
`PAYMENT_CREATED/SUCCEEDED/FAILED/CANCELLED/REFUNDED`. Metadata holds document numbers, changed
field names, from/to status, currency and server-computed amounts. It never holds notes, billing
details, provider names or provider references.

## Code map

- `server/src/commercial/` — money, transitions, numbering, scope, validation, repositories, services, client projections.
- `server/src/routes/commercial.ts` — staff and client route registration.
- `src/staff/commercial/`, `src/staff/pages/commercial/` — staff workspace.
- `src/portal/commercial/`, `src/portal/pages/commercial/` — client portal.

## Not in P12

Live payment providers, card collection, stored credentials, FX, tax automation, ERP sync,
e-signature, public proposal links, anonymous invoice access, subscriptions, refund workflows beyond
the status record, advanced analytics, notifications, support/ticketing, enterprise IAM and AI Ops.
