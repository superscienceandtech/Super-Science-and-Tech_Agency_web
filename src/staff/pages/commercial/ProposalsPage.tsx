import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatDay, formatMoney } from '../../../lib/commercialFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { FormFeedback } from '../../components/FormFeedback.tsx'
import { useSubmit } from '../../hooks/useSubmit.ts'
import { hasPermission } from '../../lib/permissions.ts'
import { useOrganizationScope } from '../../scope/OrganizationScopeContext.ts'
import { createProposal, fetchProposals } from '../../commercial/api.ts'
import { AccountSelect } from '../../commercial/components/AccountSelect.tsx'
import { useActiveAccounts } from '../../commercial/useActiveAccounts.ts'
import { CommercialList } from '../../commercial/components/CommercialList.tsx'
import { LineItemsEditor } from '../../commercial/components/LineItems.tsx'
import { emptyLine, lineItemsPayload } from '../../commercial/lineItems.ts'
import { commercialOrganizationFilter } from '../../commercial/transitions.ts'
import { PROPOSAL_STATUSES, type Proposal } from '../../commercial/types.ts'

export function ProposalsPage() {
  const { session } = useStaffAuth()
  return (
    <section className="staff-page">
      <PageMeta path="/staff/commercial/proposals" />
      <p className="staff-kicker">Commercial</p>
      <h1>Proposals</h1>
      <p className="staff-lede">Clients see a proposal in their portal only after it is sent.</p>
      <CommercialList<Proposal>
        name="proposals"
        noun="proposals"
        searchHint="Matches title, proposal number or account name."
        statuses={PROPOSAL_STATUSES}
        load={fetchProposals}
        href={(row) => `/staff/commercial/proposals/${row.id}`}
        renderRow={(row) => (
          <>
            <strong>
              {row.proposalNumber} · {row.title}
            </strong>
            <span>
              {commercialStatusLabel(row.status)} · {row.accountName} · {formatMoney(row.total, row.currency)}
              {row.validUntil ? ` · Valid until ${formatDay(row.validUntil)}` : ''}
            </span>
          </>
        )}
      />
      {hasPermission(session, 'commercial.proposals.create') ? <CreateProposalForm /> : null}
    </section>
  )
}

function CreateProposalForm() {
  const navigate = useNavigate()
  const { organizationId } = useOrganizationScope()
  const accounts = useActiveAccounts(commercialOrganizationFilter(organizationId))
  const [accountId, setAccountId] = useState('')
  const [title, setTitle] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState(() => [emptyLine()])
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const items = lineItemsPayload(lines)
    if (!items.ok) {
      form.fail(items.error)
      return
    }
    let createdId = ''
    const saved = await form.submit(async () => {
      const created = await createProposal({
        accountId,
        title: title.trim(),
        items: items.items,
        ...(validUntil ? { validUntil } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      })
      createdId = created.id
    }, 'Proposal created.')
    if (saved && createdId) navigate(`/staff/commercial/proposals/${createdId}`)
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>New proposal</h2>
      {accounts.status === 'error' ? <ErrorState message={accounts.error ?? 'Accounts could not be loaded.'} onRetry={accounts.reload} /> : null}
      <AccountSelect id="proposal-account" accounts={accounts.data?.data ?? []} value={accountId} onChange={setAccountId} />
      <label htmlFor="proposal-title">Title</label>
      <input id="proposal-title" required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
      <label htmlFor="proposal-valid">Valid until (optional)</label>
      <input id="proposal-valid" type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
      <LineItemsEditor idPrefix="proposal-line" lines={lines} onChange={setLines} />
      <label htmlFor="proposal-notes">Internal notes (never shown to clients)</label>
      <textarea id="proposal-notes" maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy || !accountId}>
        {form.busy ? 'Saving…' : 'Create draft proposal'}
      </button>
    </form>
  )
}
