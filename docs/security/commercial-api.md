# Commercial API security (P12)

The commercial API records financial documents. **It does not process payments.** Payment rows are
records only; there is no provider integration, and card numbers, CVV, bank passwords and payment
credentials are never accepted or stored.

## Staff endpoints (`/api/v1/commercial`)

All staff routes require the `sst_staff_session` cookie, an ACTIVE staff user and the listed permission.
Mutations also pass the origin/CSRF check (403 `ORIGIN_NOT_ALLOWED`).

| Method and path | Permission |
| --- | --- |
| `GET /summary` | any `commercial.*.read` (sections without read permission are `null`) |
| `GET/POST /accounts`, `GET/PATCH /accounts/:id` | `commercial.accounts.read` / `create` / `update` |
| `GET/POST /proposals`, `GET/PATCH /proposals/:id` | `commercial.proposals.read` / `create` / `update` |
| `POST /proposals/:id/status` | `commercial.proposals.send` for SENT, otherwise `commercial.proposals.update` |
| `GET/POST /contracts`, `GET/PATCH /contracts/:id`, `POST /contracts/:id/status` | `commercial.contracts.read` / `create` / `update` |
| `GET/POST /invoices`, `GET/PATCH /invoices/:id` | `commercial.invoices.read` / `create` / `update` |
| `POST /invoices/:id/issue` | `commercial.invoices.issue` |
| `POST /invoices/:id/status` (OVERDUE, VOID, CANCELLED) | `commercial.invoices.update` |
| `GET/POST /payments`, `GET /payments/:id` | `commercial.payments.read` / `create` |
| `POST /payments/:id/status` | `commercial.payments.create` |

There is no DELETE endpoint and no delete permission. Payments cannot be edited, only moved through
their state machine.

### Role matrix

| Role | Commercial access |
| --- | --- |
| VIEWER, STAFF | none (CRM roles) |
| SALES | accounts read/create/update, proposals read/create/update/send, contracts read |
| MANAGER | all 16 commercial permissions |
| ADMIN | all 16 commercial permissions |

SALES cannot see invoices or payments. MANAGER gains no staff-management permission. Tests assert
that the database grants equal the code matrix and that no role has a delete permission.

## Client endpoints (`/api/v1/client`)

Read-only. Require the `sst_client_session` cookie, an active organization selection and the permission.

| Path | Permission | Roles |
| --- | --- | --- |
| `GET /commercial/summary` | `portal.commercial.read` | viewer, member, admin |
| `GET /proposals`, `GET /proposals/:number` | `portal.proposals.read` | viewer, member, admin |
| `GET /contracts`, `GET /contracts/:number` | `portal.contracts.read` | viewer, member, admin |
| `GET /invoices`, `GET /invoices/:number` | `portal.invoices.read` | member, admin |
| `GET /payments`, `GET /payments/:number` | `portal.payments.read` | member, admin |

Client permissions are separate keys from staff permissions. There are no client mutation routes.

Client responses use dedicated DTOs (`server/src/commercial/clientDtos.ts`): no database ids,
organization ids, internal notes, staff fields, provider names or provider references. Documents are
addressed by number (`INV-000001`); malformed numbers return 400 and unknown or unshared numbers 404.

## Isolation

- Staff scope = ACTIVE memberships in ACTIVE organizations. Cross-organization reads and writes return
  404; a disabled organization exposes nothing.
- Client scope = the session's active organization, which must be an ACTIVE membership in an ACTIVE
  organization. Multi-organization clients get 403 until they select one. Query parameters such as
  `organizationId` are rejected (400) by strict schemas.
- Staff and client cookies are not interchangeable (401 on the other surface).
- Linked ids (account, contract, proposal, invoice, company) are resolved inside the caller's scope and
  must match the same account and currency; the database repeats this with composite foreign keys.

## Input handling

- Strict Zod schemas reject unknown fields, JSON numbers for money and browser totals.
- Amounts: up to 12 integer digits, 2 decimals, non-negative; payment amount > 0; quantity > 0 with
  up to 4 decimals. Discount cannot exceed the line amount. Dates are ISO dates; due ≥ issue; end ≥ start.
- Payment `providerReference` values that look like card numbers (13–19 digits) are rejected.
- Search uses parameterized `ILIKE … ESCAPE` with a 100-character limit; sort fields are not accepted.
- Lists are server-paged (limit ≤ 100). Detail views load items with one extra bounded query.

## Errors and limits

Standard safe error bodies: 400 `VALIDATION_ERROR`, 401, 403 `FORBIDDEN`, 404 `NOT_FOUND`,
409 `CONFLICT` for invalid transitions, over-payment and duplicate names, 429 from the global rate
limit, 503 `AUDIT_UNAVAILABLE`. No SQL, stack traces or internal ids appear in errors.

## Audit and transactions

Commercial writes run in one transaction with their audit event (see `docs/architecture/commercial-operations.md`).
Authorization denials are logged as `AUTHORIZATION_DENIED`.

## Indexing

`/portal` and `/staff` pages are served with `noindex, follow` and `robots.txt` disallows both.
There are no public proposal or invoice links.
