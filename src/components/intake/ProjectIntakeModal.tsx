import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, MouseEvent as ReactMouseEvent } from 'react'
import { briefFromForm, FIELD_ORDER, isHoneypotFilled, submitBrief, validateAttachment, validateBrief } from '../../lib/intake.ts'
import type { BriefErrors, BriefField, SubmitResult } from '../../lib/intake.ts'
import { Eyebrow } from '../ui/Eyebrow.tsx'
import { IntakeForm } from './IntakeForm.tsx'
import { IntakeSuccess } from './IntakeSuccess.tsx'

type SubmitState = { kind: 'idle' } | { kind: 'submitting' } | { kind: 'done'; result: SubmitResult }

type ProjectIntakeModalProps = {
  open: boolean
  onClose: () => void
}

export function ProjectIntakeModal({ open, onClose }: ProjectIntakeModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const baseId = useId()
  const [attempted, setAttempted] = useState(false)
  const [errors, setErrors] = useState<BriefErrors>({})
  const [submitState, setSubmitState] = useState<SubmitState>({ kind: 'idle' })
  const [formStartedAt, setFormStartedAt] = useState(() => Date.now())

  const fieldId = (field: BriefField) => `${baseId}-${field}`

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      setAttempted(false)
      setErrors({})
      setSubmitState({ kind: 'idle' })
      setFormStartedAt(Date.now())
      formRef.current?.reset()
      dialog.showModal()
      panelRef.current?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    if (submitState.kind === 'done' && submitState.result.status !== 'error') panelRef.current?.focus()
  }, [submitState])

  const requestClose = () => dialogRef.current?.close()

  const handleBackdropClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current
    if (!dialog || event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    const outside =
      event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom
    if (outside) dialog.close()
  }

  const revalidate = () => {
    const form = formRef.current
    if (!form) return
    setErrors(validateBrief(briefFromForm(form)))
  }

  const handleFormChange = (event: FormEvent<HTMLFormElement>) => {
    const target = event.target as HTMLInputElement
    if (target.name === 'attachment') {
      const attachmentError = validateAttachment(target.files?.[0] ?? null)
      setErrors((current) => ({ ...current, attachment: attachmentError }))
      return
    }
    if (attempted) revalidate()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    if (isHoneypotFilled(form)) {
      setSubmitState({ kind: 'idle' })
      return
    }
    const brief = briefFromForm(form)
    const nextErrors = validateBrief(brief)
    setAttempted(true)
    setErrors(nextErrors)
    const firstInvalid = FIELD_ORDER.find((field) => nextErrors[field])
    if (firstInvalid) {
      document.getElementById(fieldId(firstInvalid))?.focus()
      return
    }
    setSubmitState({ kind: 'submitting' })
    const result = await submitBrief(brief)
    setSubmitState({ kind: 'done', result })
  }

  const submitting = submitState.kind === 'submitting'
  const result = submitState.kind === 'done' ? submitState.result : null
  const showForm = !result || result.status === 'error'
  const titleId = `${baseId}-title`
  const introId = `${baseId}-intro`

  return (
    <dialog
      className="project-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={introId}
      onClose={onClose}
      onClick={handleBackdropClick}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          requestClose()
        }
      }}
    >
      <div className="project-modal" ref={panelRef} tabIndex={-1}>
        <button className="modal-close" type="button" aria-label="Close project form" onClick={requestClose}>
          <span aria-hidden="true">x</span>
        </button>

        {result?.status === 'sent' || result?.status === 'mailto' ? (
          <IntakeSuccess result={result} titleId={titleId} introId={introId} onClose={requestClose} />
        ) : null}

        {showForm && (
          <>
            <Eyebrow>Start a project / Qualification</Eyebrow>
            <h2 id={titleId}>
              Give us the <br />
              <em>full picture.</em>
            </h2>
            <p className="modal-intro" id={introId}>
              Your brief helps us understand the shape of the work before a discovery conversation. Required fields are marked.
            </p>
            <IntakeForm
              formRef={formRef}
              fieldId={fieldId}
              attempted={attempted}
              errors={errors}
              submitting={submitting}
              result={result}
              formStartedAt={formStartedAt}
              onSubmit={handleSubmit}
              onChange={handleFormChange}
            />
          </>
        )}
      </div>
    </dialog>
  )
}
