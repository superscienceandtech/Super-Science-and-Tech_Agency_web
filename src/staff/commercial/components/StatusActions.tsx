import { useState } from 'react'
import { commercialStatusLabel } from '../../../lib/commercialFormat.ts'
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx'
import { IRREVERSIBLE_STATUSES, NEGATIVE_STATUSES } from '../transitions.ts'

export function StatusActions<S extends string>({
  heading,
  statuses,
  busy,
  noun,
  actionLabel = (status) => `Mark as ${commercialStatusLabel(status).toLowerCase()}`,
  onChange,
}: {
  heading: string
  statuses: readonly S[]
  busy: boolean
  noun: string
  actionLabel?: (status: S) => string
  onChange: (status: S) => void
}) {
  const [pending, setPending] = useState<S | null>(null)
  if (statuses.length === 0) return null
  return (
    <div className="staff-status-actions">
      <h3>{heading}</h3>
      <div className="staff-actions">
        {statuses.map((status) => (
          <button
            key={status}
            className={NEGATIVE_STATUSES.has(status) ? 'button button-small staff-button-secondary' : 'button button-small'}
            type="button"
            disabled={busy}
            onClick={() => (IRREVERSIBLE_STATUSES.has(status) ? setPending(status) : onChange(status))}
          >
            {actionLabel(status)}
          </button>
        ))}
      </div>
      <ConfirmDialog
        open={pending !== null}
        title={pending ? `${actionLabel(pending)}?` : ''}
        message={`This ${noun} will move to ${pending ? commercialStatusLabel(pending).toLowerCase() : ''}. This cannot be undone.`}
        confirmLabel="Confirm"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) onChange(pending)
          setPending(null)
        }}
      />
    </div>
  )
}
