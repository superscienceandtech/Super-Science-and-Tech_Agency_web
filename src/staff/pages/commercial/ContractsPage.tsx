import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatDay } from '../../../lib/commercialFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { FormFeedback } from '../../components/FormFeedback.tsx'
import { useStaffQuery } from '../../hooks/useStaffQuery.ts'
import { useSubmit } from '../../hooks/useSubmit.ts'
import { isUuid, listKey, listQuery } from '../../lib/paging.ts'
import { hasPermission } from '../../lib/permissions.ts'
import { useOrganizationScope } from '../../scope/OrganizationScopeContext.ts'
import { createContract, fetchContracts, fetchProposals } from '../../commercial/api.ts'
import { AccountSelect } from '../../commercial/components/AccountSelect.tsx'
import { useActiveAccounts } from '../../commercial/useActiveAccounts.ts'
import { CommercialList } from '../../commercial/components/CommercialList.tsx'
import { commercialOrganizationFilter } from '../../commercial/transitions.ts'
import { CONTRACT_STATUSES, type Contract } from '../../commercial/types.ts'

export function ContractsPage() {
  const { session } = useStaffAuth()
  return (
    <section className="staff-page">
      <PageMeta path="/staff/commercial/contracts" />
      <p className="staff-kicker">Commercial</p>
      <h1>Contracts</h1>
      <p className="staff-lede">
        Contract records track agreement status only. There is no e-signature here: record the signing date once the client has signed
        outside this system. Clients see a contract once it is sent for signature.
      </p>
      <CommercialList<Contract>
        name="contracts"
        noun="contracts"
        searchHint="Matches title, contract number or account name."
        statuses={CONTRACT_STATUSES}
        load={fetchContracts}
        href={(row) => `/staff/commercial/contracts/${row.id}`}
        renderRow={(row) => (
          <>
            <strong>
              {row.contractNumber} · {row.title}
            </strong>
            <span>
              {commercialStatusLabel(row.status)} · {row.accountName}
              {row.startDate ? ` · ${formatDay(row.startDate)} to ${formatDay(row.endDate)}` : ''}
            </span>
          </>
        )}
      />
      {hasPermission(session, 'commercial.contracts.create') ? <CreateContractForm /> : null}
    </section>
  )
}

function CreateContractForm() {
  const { session } = useStaffAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { organizationId } = useOrganizationScope()
  const accounts = useActiveAccounts(commercialOrganizationFilter(organizationId))
  const initialAccount = params.get('accountId') ?? ''
  const initialProposal = params.get('proposalId') ?? ''
  const [accountId, setAccountId] = useState(isUuid(initialAccount) ? initialAccount : '')
  const [proposalId, setProposalId] = useState(isUuid(initialProposal) ? initialProposal : '')
  const [title, setTitle] = useState('')
  const [effectiveDate, setEffectiveDate] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [notes, setNotes] = useState('')
  const form = useSubmit()
  const proposalsAllowed = hasPermission(session, 'commercial.proposals.read') && Boolean(accountId)
  const proposalQuery = listQuery({ accountId, status: 'ACCEPTED', limit: 100 })
  const proposals = useStaffQuery(
    listKey('contract-proposal-options', proposalQuery),
    () => (proposalsAllowed ? fetchProposals(proposalQuery) : Promise.resolve(null)),
    () => false,
  )

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (startDate && endDate && endDate < startDate) {
      form.fail('The end date must not be before the start date.')
      return
    }
    let createdId = ''
    const saved = await form.submit(async () => {
      const created = await createContract({
        accountId,
        title: title.trim(),
        ...(proposalId ? { proposalId } : {}),
        ...(effectiveDate ? { effectiveDate } : {}),
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      })
      createdId = created.id
    }, 'Contract created.')
    if (saved && createdId) navigate(`/staff/commercial/contracts/${createdId}`)
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>New contract</h2>
      {accounts.status === 'error' ? <ErrorState message={accounts.error ?? 'Accounts could not be loaded.'} onRetry={accounts.reload} /> : null}
      <AccountSelect
        id="contract-account"
        accounts={accounts.data?.data ?? []}
        value={accountId}
        onChange={(value) => {
          setAccountId(value)
          setProposalId('')
        }}
      />
      {proposalsAllowed && proposals.data ? (
        <>
          <label htmlFor="contract-proposal">Accepted proposal (optional)</label>
          <select id="contract-proposal" value={proposalId} onChange={(event) => setProposalId(event.target.value)}>
            <option value="">No linked proposal</option>
            {proposals.data.data.map((proposal) => (
              <option key={proposal.id} value={proposal.id}>
                {proposal.proposalNumber} · {proposal.title}
              </option>
            ))}
          </select>
        </>
      ) : null}
      <label htmlFor="contract-title">Title</label>
      <input id="contract-title" required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
      <label htmlFor="contract-effective">Effective date (optional)</label>
      <input id="contract-effective" type="date" value={effectiveDate} onChange={(event) => setEffectiveDate(event.target.value)} />
      <label htmlFor="contract-start">Start date (optional)</label>
      <input id="contract-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
      <label htmlFor="contract-end">End date (optional)</label>
      <input id="contract-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
      <label htmlFor="contract-notes">Internal notes (never shown to clients)</label>
      <textarea id="contract-notes" maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy || !accountId}>
        {form.busy ? 'Saving…' : 'Create draft contract'}
      </button>
    </form>
  )
}
