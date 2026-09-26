# Commercial workspace guide

This covers the P12 commercial foundation for staff and clients.

> **Payment records are not payment processing.** Recording a payment in this system does not charge,
> capture, transfer or refund money. Take and refund payments through your bank or processor, then
> record the outcome here. Never enter card numbers, security codes or bank credentials.

## Staff workflow (`/staff/commercial`)

1. **Account** — `/staff/commercial/accounts`. Create a billing account in your organization with a
   3-letter currency (for example `USD`, `EUR`, `BDT`). Optionally link a CRM company from the same
   organization. The currency locks once a priced document exists.
2. **Proposal** — `/staff/commercial/proposals`. Add line items (description, quantity, unit price,
   optional discount and tax). The server calculates every total. Send it when ready; the client then
   sees it in the portal. Record viewed, accepted or rejected outcomes as they happen.
3. **Contract** — from an accepted proposal, create a contract, send it for signature (shares it with the
   client), then record the signing date once it is signed outside the system.
4. **Invoice** — create a draft (copying the accepted proposal's lines or entering new ones), set the due
   date and issue it. Issuing locks the lines and shares the invoice with the client.
5. **Payment record** — on the invoice page, record a payment as pending or succeeded. Succeeded
   payments reduce the balance; refunds increase it again. Amounts above the balance are refused.

The overview at `/staff/commercial` shows counts and per-currency totals from stored records only.
The organization selector filters views; the server still limits results to your memberships.

### Who can do what

| Role | Access |
| --- | --- |
| SALES | accounts, proposals (including send), contracts read-only |
| MANAGER, ADMIN | everything above plus contracts, invoices and payment records |
| VIEWER, STAFF | no commercial access |

## Client portal

Clients see only what has been shared with their active organization:

| Page | Shows | Roles |
| --- | --- | --- |
| `/portal/commercial` | billing accounts, counts, outstanding balance, payments recorded | all client roles (money sections for member and admin) |
| `/portal/proposals` | sent proposals with line items | all client roles |
| `/portal/contracts` | contracts sent for signature and later | all client roles |
| `/portal/invoices` | issued invoices with balance | member, admin |
| `/portal/payments` | payment records on issued invoices | member, admin |

The portal is read-only for commercial data. Clients cannot accept, pay or edit anything here, and they
never see internal notes or payment provider references.

## Local development

Apply the migration, then use the staff workspace:

```powershell
cd server
npm run migrate
```

No commercial data is seeded. Create an account, proposal and invoice through the UI or API to see the flow.

## Further reading

- `docs/architecture/commercial-operations.md` — data model, money rules, numbering, state machines.
- `docs/security/commercial-api.md` — endpoints, permissions, isolation and input rules.
