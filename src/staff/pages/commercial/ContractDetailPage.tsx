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
import { fetchContract, setContractStatus, updateContract } from '../../commercial/api.ts'
import { StatusActions } from '../../commercial/components/StatusActions.tsx'
import { CONTRACT_NEXT, localDateTimeToIso } from '../../commercial/transitions.ts'
import type { Contract, ContractStatus } from '../../commercial/types.ts'

const CONTRACT_ACTION_LABELS: Partial<Record<ContractStatus, string>> = {
  PENDING_SIGNATURE: 'Send for signature',
  EXPIRED: 'Mark as expired',
  TERMINATED: 'Terminate contract',
  CANCELLED: 'Cancel contract',
}

export function ContractDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const contract = useStaffQuery(`commercial-contract:${id}`, () => fetchContract(id), () => false)
  const status = useSubmit()
  const record = contract.data
  const canUpdate = hasPermission(session, 'commercial.contracts.update')
  const next = record && canUpdate ? CONTRACT_NEXT[record.status].filter((value) => value !== 'ACTIVE') : []

  const changeStatus = async (value: Exclude<ContractStatus, 'DRAFT'>) => {
    if (!record) return
    const saved = await status.submit(
      () => setContractStatus(record.id, { status: value }),
      `Contract is now ${commercialStatusLabel(value).toLowerCase()}.`,
    )
    if (saved) contract.reload()
  }

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/commercial/contracts/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/commercial/contracts">Contracts</Link>
      </p>
      {contract.status === 'loading' ? <LoadingState label="Loading contract" /> : null}
      {contract.status === 'error' ? (
        <ErrorState message={contract.error ?? 'This contract is not available.'} onRetry={contract.reload} />
      ) : null}
      {record ? (
        <>
          <h1>
            {record.contractNumber} · {record.title}
          </h1>
          <p>
            <StatusBadge label={commercialStatusLabel(record.status)} />{' '}
            <Link to={`/staff/commercial/accounts/${record.accountId}`}>{record.accountName}</Link>
          </p>
          <dl className="staff-facts">
            <div>
              <dt>Proposal</dt>
              <dd>
                {record.proposalId && record.proposalNumber ? (
                  <Link to={`/staff/commercial/proposals/${record.proposalId}`}>{record.proposalNumber}</Link>
                ) : (
                  'None'
                )}
              </dd>
            </div>
            <div>
              <dt>Effective</dt>
              <dd>{formatDay(record.effectiveDate)}</dd>
            </div>
            <div>
              <dt>Term</dt>
              <dd>
                {formatDay(record.startDate)} to {formatDay(record.endDate)}
              </dd>
            </div>
            <div>
              <dt>Shared with client</dt>
              <dd>{record.sharedAt ? formatDate(record.sharedAt) : 'Not shared'}</dd>
            </div>
            <div>
              <dt>Signed (recorded)</dt>
              <dd>{record.signedAt ? formatDate(record.signedAt) : 'Not signed'}</dd>
            </div>
          </dl>
          <h2>Internal notes</h2>
          <p className="staff-text">{record.notes ?? 'No notes.'}</p>
          <StatusActions
            heading="Status"
            noun="contract"
            statuses={next}
            busy={status.busy}
            actionLabel={(value) => CONTRACT_ACTION_LABELS[value] ?? commercialStatusLabel(value)}
            onChange={(value) => void changeStatus(value)}
          />
          <FormFeedback error={status.error} success={status.success} />
          {canUpdate && record.status === 'PENDING_SIGNATURE' ? <ActivateForm contract={record} form={status} onSaved={contract.reload} /> : null}
          {canUpdate ? <ContractEditForm key={record.id} contract={record} onSaved={contract.reload} /> : null}
        </>
      ) : null}
    </section>
  )
}

/** Uses the page-level submitter so the result stays announced after the form unmounts. */
function ActivateForm({
  contract,
  form,
  onSaved,
}: {
  contract: Contract
  form: ReturnType<typeof useSubmit>
  onSaved: () => void
}) {
  const [signedAt, setSignedAt] = useState('')

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const iso = localDateTimeToIso(signedAt)
    if (signedAt && !iso) {
      form.fail('Enter a valid signing date and time.')
      return
    }
    const saved = await form.submit(
      () => setContractStatus(contract.id, { status: 'ACTIVE', ...(iso ? { signedAt: iso } : {}) }),
      'Contract recorded as signed and active.',
    )
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>Record signature</h2>
      <p className="staff-meta">
        Records that the client signed outside this system. Leave the time empty to use the current time. Future times are refused.
      </p>
      <label htmlFor="contract-signed-at">Signed at (optional)</label>
      <input id="contract-signed-at" type="datetime-local" value={signedAt} onChange={(event) => setSignedAt(event.target.value)} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Mark as signed and active'}
      </button>
    </form>
  )
}

function ContractEditForm({ contract, onSaved }: { contract: Contract; onSaved: () => void }) {
  const draft = contract.status === 'DRAFT'
  const [title, setTitle] = useState(contract.title)
  const [effectiveDate, setEffectiveDate] = useState(contract.effectiveDate ?? '')
  const [startDate, setStartDate] = useState(contract.startDate ?? '')
  const [endDate, setEndDate] = useState(contract.endDate ?? '')
  const [notes, setNotes] = useState(contract.notes ?? '')
  const form = useSubmit()

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const body: Parameters<typeof updateContract>[1] = {}
    if (notes.trim() !== (contract.notes ?? '')) body.notes = notes.trim() || null
    if (draft) {
      if (startDate && endDate && endDate < startDate) {
        form.fail('The end date must not be before the start date.')
        return
      }
      if (title.trim() !== contract.title) body.title = title.trim()
      if (effectiveDate !== (contract.effectiveDate ?? '')) body.effectiveDate = effectiveDate || null
      if (startDate !== (contract.startDate ?? '')) body.startDate = startDate || null
      if (endDate !== (contract.endDate ?? '')) body.endDate = endDate || null
    }
    if (Object.keys(body).length === 0) {
      form.fail('Nothing has changed.')
      return
    }
    const saved = await form.submit(() => updateContract(contract.id, body), 'Contract saved.')
    if (saved) onSaved()
  }

  return (
    <form className="staff-form" onSubmit={(event) => void onSubmit(event)}>
      <h2>{draft ? 'Edit draft' : 'Edit internal notes'}</h2>
      {!draft ? <p className="staff-meta">Terms are locked after a contract leaves draft.</p> : null}
      {draft ? (
        <>
          <label htmlFor="edit-contract-title">Title</label>
          <input id="edit-contract-title" required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
          <label htmlFor="edit-contract-effective">Effective date</label>
          <input
            id="edit-contract-effective"
            type="date"
            value={effectiveDate}
            onChange={(event) => setEffectiveDate(event.target.value)}
          />
          <label htmlFor="edit-contract-start">Start date</label>
          <input id="edit-contract-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          <label htmlFor="edit-contract-end">End date</label>
          <input id="edit-contract-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        </>
      ) : null}
      <label htmlFor="edit-contract-notes">Internal notes (never shown to clients)</label>
      <textarea id="edit-contract-notes" maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      <FormFeedback error={form.error} success={form.success} />
      <button className="button button-small" type="submit" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Save contract'}
      </button>
    </form>
  )
}
