import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatDay } from '../../../lib/commercialFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { FormFeedback } from '../../components/FormFeedback.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { useStaffQuery } from '../../hooks/useStaffQuery.ts'
import { useSubmit } from '../../hooks/useSubmit.ts'
import { formatDate } from '../../lib/labels.ts'
import { hasPermission } from '../../lib/permissions.ts'
import { fetchProposal, setProposalStatus, updateProposal } from '../../commercial/api.ts'
import { LineItemsEditor, LineItemsTable, TotalsFacts } from '../../commercial/components/LineItems.tsx'
import { StatusActions } from '../../commercial/components/StatusActions.tsx'
import { draftsFromItems, lineItemsPayload } from '../../commercial/lineItems.ts'
import { PROPOSAL_NEXT } from '../../commercial/transitions.ts'
import type { ProposalDetail, ProposalStatus } from '../../commercial/types.ts'

const PROPOSAL_ACTION_LABELS: Partial<Record<ProposalStatus, string>> = {
  SENT: 'Send to client',
  VIEWED: 'Record client viewed',
  ACCEPTED: 'Record acceptance',
  REJECTED: 'Record rejection',
  EXPIRED: 'Mark as expired',
  CANCELLED: 'Cancel proposal',
}

export function ProposalDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const proposal = useStaffQuery(`commercial-proposal:${id}`, () => fetchProposal(id), () => false)
  const status = useSubmit()
  const record = proposal.data
  const canUpdate = hasPermission(session, 'commercial.proposals.update')
  const canSend = hasPermission(session, 'commercial.proposals.send')

  const allowedNext = record
    ? PROPOSAL_NEXT[record.status].filter((next) => (next === 'SENT' ? canSend : canUpdate))
    : []

  const changeStatus = async (next: Exclude<ProposalStatus, 'DRAFT'>) => {
    if (!record) return
    const saved = await status.submit(() => setProposalStatus(record.id, next), `Proposal is now ${commercialStatusLabel(next).toLowerCase()}.`)
    if (saved) proposal.reload()
  }

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/commercial/proposals/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/commercial/proposals">Proposals</Link>
      </p>
      {proposal.status === 'loading' ? <LoadingState label="Loading proposal" /> : null}
      {proposal.status === 'error' ? (
        <ErrorState message={proposal.error ?? 'This proposal is not available.'} onRetry={proposal.reload} />
      ) : null}
      {record ? (
        <>
          <h1>
            {record.proposalNumber} · {record.title}
          </h1>
          <p>
            <StatusBadge label={commercialStatusLabel(record.status)} />{' '}
            <Link to={`/staff/commercial/accounts/${record.accountId}`}>{record.accountName}</Link> · {record.currency}
          </p>
          <dl className="staff-facts">
            <div>
              <dt>Valid until</dt>
              <dd>{formatDay(record.validUntil)}</dd>
            </div>
            <div>
              <dt>Sent</dt>
              <dd>{record.sentAt ? formatDate(record.sentAt) : 'Not sent'}</dd>
            </div>
            <div>
              <dt>Accepted</dt>
              <dd>{record.acceptedAt ? formatDate(record.acceptedAt) : 'No'}</dd>
            </div>
            <div>
              <dt>Rejected</dt>
              <dd>{record.rejectedAt ? formatDate(record.rejectedAt) : 'No'}</dd>
            </div>
          </dl>
          <TotalsFacts document={record} />
          <LineItemsTable items={record.items} currency={record.currency} caption={`Line items for ${record.proposalNumber}`} />
          <h2>Internal notes</h2>
          <p className="staff-text">{record.notes ?? 'No notes.'}</p>
          {record.status === 'DRAFT' ? (
            <p className="staff-meta">This draft is not visible to the client. Sending shares it in the client portal.</p>
          ) : null}
          <StatusActions
            heading="Status"
            noun="proposal"
            statuses={allowedNext}
            busy={status.busy}
            actionLabel={(next) => PROPOSAL_ACTION_LABELS[next] ?? commercialStatusLabel(next)}
            onChange={(next) => void changeStatus(next)}
          />
          <FormFeedback error={status.error} success={status.success} />
          {record.status === 'ACCEPTED' ? <NextSteps proposal={record} /> : null}
          {canUpdate ? <ProposalEditForm key={record.id} proposal={record} onSaved={proposal.reload} /> : null}
        </>
      ) : null}
    </section>
  )
}

function NextSteps({ proposal }: { proposal: ProposalDetail }) {
  const { session } = useStaffAuth()
  const query = `accountId=${proposal.accountId}&proposalId=${proposal.id}`
  const contract = hasPermission(session, 'commercial.contracts.create')
  const invoice = hasPermission(session, 'commercial.invoices.create')
  if (!contract && !invoice) return null
  return (
    <section aria-labelledby="proposal-next">
      <h2 id="proposal-next">Next steps</h2>
      <ul className="staff-actions">
        {contract ? (
          <li>
            <Link to={`/staff/commercial/contracts?${query}`}>Create a contract from this proposal</Link>
          </li>
        ) : null}
        {invoice ? (
          <li>
            <Link to={`/staff/commercial/invoices?${query}`}>Create an invoice from this proposal</Link>
          </li>
        ) : null}
      </ul>
    </section>
  )
}

function ProposalEditForm({ proposal, onSaved }: { proposal: ProposalDetail; onSaved: () => void }) {
  const draft = proposal.status === 'DRAFT'
  const [title, setTitle] = useState(proposal.title)
  const [validUntil, setValidUntil] = useState(proposal.validUntil ?? '')
  const [notes, setNotes] = useState(proposal.notes ?? '')
  const [lines, setLines] = useState(() => draftsFromItems(proposal.items))
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const body: Parameters<typeof updateProposal>[1] = {}
    if (notes.trim() !== (proposal.notes ?? '')) body.notes = notes.trim() || null
    if (draft) {
      const items = lineItemsPayload(lines)
      if (!items.ok) {
        form.fail(items.error)
        return
      }
      if (title.trim() !== proposal.title) body.title = title.trim()
      if (validUntil !== (proposal.validUntil ?? '')) body.validUntil = validUntil || null
      body.items = items.items
    }
    if (Object.keys(body).length === 0) {
      form.fail('Nothing has changed.')
      return
    }
    const saved = await form.submit(() => updateProposal(proposal.id, body), 'Proposal saved.')
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>{draft ? 'Edit draft' : 'Edit internal notes'}</h2>
      {!draft ? <p className="staff-meta">Terms and prices are locked after a proposal leaves draft.</p> : null}
      {draft ? (
        <>
          <label htmlFor="edit-proposal-title">Title</label>
          <input id="edit-proposal-title" required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
          <label htmlFor="edit-proposal-valid">Valid until</label>
          <input id="edit-proposal-valid" type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
          <LineItemsEditor idPrefix="edit-proposal-line" lines={lines} onChange={setLines} />
        </>
      ) : null}
      <label htmlFor="edit-proposal-notes">Internal notes (never shown to clients)</label>
      <textarea id="edit-proposal-notes" maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Save proposal'}
      </button>
    </form>
  )
}
