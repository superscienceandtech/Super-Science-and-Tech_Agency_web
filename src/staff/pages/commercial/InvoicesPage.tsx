import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatDay, formatMoney } from '../../../lib/commercialFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { FormFeedback } from '../../components/FormFeedback.tsx'
import { useStaffQuery } from '../../hooks/useStaffQuery.ts'
import { useSubmit } from '../../hooks/useSubmit.ts'
import { isUuid, listKey, listQuery } from '../../lib/paging.ts'
import { hasPermission } from '../../lib/permissions.ts'
import { useOrganizationScope } from '../../scope/OrganizationScopeContext.ts'
import { createInvoice, fetchContracts, fetchInvoices, fetchProposals } from '../../commercial/api.ts'
import { AccountSelect } from '../../commercial/components/AccountSelect.tsx'
import { useActiveAccounts } from '../../commercial/useActiveAccounts.ts'
import { CommercialList } from '../../commercial/components/CommercialList.tsx'
import { LineItemsEditor } from '../../commercial/components/LineItems.tsx'
import { emptyLine, lineItemsPayload } from '../../commercial/lineItems.ts'
import { commercialOrganizationFilter } from '../../commercial/transitions.ts'
import { INVOICE_STATUSES, type Invoice } from '../../commercial/types.ts'

const INVOICEABLE_CONTRACTS = new Set(['ACTIVE', 'EXPIRED', 'TERMINATED'])

export function InvoicesPage() {
  const { session } = useStaffAuth()
  return (
    <section className="staff-page">
      <PageMeta path="/staff/commercial/invoices" />
      <p className="staff-kicker">Commercial</p>
      <h1>Invoices</h1>
      <p className="staff-lede">
        Paid and balance amounts are derived from succeeded payment records. Clients see an invoice once it is issued.
      </p>
      <CommercialList<Invoice>
        name="invoices"
        noun="invoices"
        searchHint="Matches invoice number or account name."
        statuses={INVOICE_STATUSES}
        load={fetchInvoices}
        href={(row) => `/staff/commercial/invoices/${row.id}`}
        renderRow={(row) => (
          <>
            <strong>
              {row.invoiceNumber} · {row.accountName}
            </strong>
            <span>
              {commercialStatusLabel(row.status)} · Total {formatMoney(row.total, row.currency)} · Due{' '}
              {formatMoney(row.amountDue, row.currency)}
              {row.dueDate ? ` · Due date ${formatDay(row.dueDate)}` : ''}
            </span>
          </>
        )}
      />
      {hasPermission(session, 'commercial.invoices.create') ? <CreateInvoiceForm /> : null}
    </section>
  )
}

function CreateInvoiceForm() {
  const { session } = useStaffAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { organizationId } = useOrganizationScope()
  const accounts = useActiveAccounts(commercialOrganizationFilter(organizationId))
  const initialAccount = params.get('accountId') ?? ''
  const initialProposal = params.get('proposalId') ?? ''
  const [accountId, setAccountId] = useState(isUuid(initialAccount) ? initialAccount : '')
  const [proposalId, setProposalId] = useState(isUuid(initialProposal) ? initialProposal : '')
  const [contractId, setContractId] = useState('')
  const [copyItems, setCopyItems] = useState(true)
  const [issueDate, setIssueDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState(() => [emptyLine()])
  const form = useSubmit()

  const proposalsAllowed = hasPermission(session, 'commercial.proposals.read') && Boolean(accountId)
  const contractsAllowed = hasPermission(session, 'commercial.contracts.read') && Boolean(accountId)
  const proposalQuery = listQuery({ accountId, status: 'ACCEPTED', limit: 100 })
  const contractQuery = listQuery({ accountId, limit: 100 })
  const proposals = useStaffQuery(
    listKey('invoice-proposal-options', proposalQuery),
    () => (proposalsAllowed ? fetchProposals(proposalQuery) : Promise.resolve(null)),
    () => false,
  )
  const contracts = useStaffQuery(
    listKey('invoice-contract-options', contractQuery),
    () => (contractsAllowed ? fetchContracts(contractQuery) : Promise.resolve(null)),
    () => false,
  )
  const useProposalItems = Boolean(proposalId) && copyItems

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (issueDate && dueDate && dueDate < issueDate) {
      form.fail('The due date must be on or after the issue date.')
      return
    }
    const items = useProposalItems ? null : lineItemsPayload(lines)
    if (items && !items.ok) {
      form.fail(items.error)
      return
    }
    let createdId = ''
    const saved = await form.submit(async () => {
      const created = await createInvoice({
        accountId,
        ...(proposalId ? { proposalId } : {}),
        ...(contractId ? { contractId } : {}),
        ...(issueDate ? { issueDate } : {}),
        ...(dueDate ? { dueDate } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(items && items.ok ? { items: items.items } : {}),
      })
      createdId = created.id
    }, 'Invoice created.')
    if (saved && createdId) navigate(`/staff/commercial/invoices/${createdId}`)
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>New invoice</h2>
      {accounts.status === 'error' ? <ErrorState message={accounts.error ?? 'Accounts could not be loaded.'} onRetry={accounts.reload} /> : null}
      <AccountSelect
        id="invoice-account"
        accounts={accounts.data?.data ?? []}
        value={accountId}
        onChange={(value) => {
          setAccountId(value)
          setProposalId('')
          setContractId('')
        }}
      />
      {contractsAllowed && contracts.data ? (
        <>
          <label htmlFor="invoice-contract">Signed contract (optional)</label>
          <select id="invoice-contract" value={contractId} onChange={(event) => setContractId(event.target.value)}>
            <option value="">No linked contract</option>
            {contracts.data.data
              .filter((contract) => INVOICEABLE_CONTRACTS.has(contract.status))
              .map((contract) => (
                <option key={contract.id} value={contract.id}>
                  {contract.contractNumber} · {contract.title}
                </option>
              ))}
          </select>
        </>
      ) : null}
      {proposalsAllowed && proposals.data ? (
        <>
          <label htmlFor="invoice-proposal">Accepted proposal (optional)</label>
          <select id="invoice-proposal" value={proposalId} onChange={(event) => setProposalId(event.target.value)}>
            <option value="">No linked proposal</option>
            {proposals.data.data.map((proposal) => (
              <option key={proposal.id} value={proposal.id}>
                {proposal.proposalNumber} · {proposal.title} · {formatMoney(proposal.total, proposal.currency)}
              </option>
            ))}
          </select>
        </>
      ) : null}
      {proposalId ? (
        <label className="staff-check">
          <input type="checkbox" checked={copyItems} onChange={(event) => setCopyItems(event.target.checked)} />
          Copy line items from the accepted proposal
        </label>
      ) : null}
      <label htmlFor="invoice-issue">Issue date (optional; defaults to the day it is issued)</label>
      <input id="invoice-issue" type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
      <label htmlFor="invoice-due">Due date</label>
      <input id="invoice-due" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
      {useProposalItems ? null : <LineItemsEditor idPrefix="invoice-line" lines={lines} onChange={setLines} />}
      <label htmlFor="invoice-notes">Internal notes (never shown to clients)</label>
      <textarea id="invoice-notes" maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy || !accountId}>
        {form.busy ? 'Saving…' : 'Create draft invoice'}
      </button>
    </form>
  )
}
