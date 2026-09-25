import type { FormEvent, RefObject } from 'react'
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_HINT,
  FIELD_ORDER,
  PROJECT_TYPES,
} from '../../lib/intake.ts'
import type { BriefErrors, BriefField, SubmitResult } from '../../lib/intake.ts'
import { Button } from '../ui/Button.tsx'
import { IntakeField } from './IntakeField.tsx'

type IntakeFormProps = {
  formRef: RefObject<HTMLFormElement | null>
  fieldId: (field: BriefField) => string
  attempted: boolean
  errors: BriefErrors
  submitting: boolean
  result: SubmitResult | null
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onChange: (event: FormEvent<HTMLFormElement>) => void
  formStartedAt: number
}

export function IntakeForm({
  formRef,
  fieldId,
  attempted,
  errors,
  submitting,
  result,
  onSubmit,
  onChange,
  formStartedAt,
}: IntakeFormProps) {
  const errorCount = Object.values(errors).filter(Boolean).length

  const describe = (field: BriefField, hintId?: string) => {
    const ids = [hintId, errors[field] ? `${fieldId(field)}-error` : undefined].filter(Boolean)
    return ids.length ? ids.join(' ') : undefined
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} onChange={onChange}>
      <div className="honeypot" aria-hidden="true">
        <label htmlFor={`${fieldId('name')}-website`}>Website</label>
        <input id={`${fieldId('name')}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <input type="hidden" name="formStartedAt" value={String(formStartedAt)} />
      {attempted && errorCount > 0 && (
        <div className="form-alert" role="alert" tabIndex={-1}>
          <strong>{errorCount === 1 ? 'One field needs attention.' : `${errorCount} fields need attention.`}</strong>
          <ul>
            {FIELD_ORDER.filter((field) => errors[field]).map((field) => (
              <li key={field}>
                <a
                  href={`#${fieldId(field)}`}
                  onClick={(event) => {
                    event.preventDefault()
                    document.getElementById(fieldId(field))?.focus()
                  }}
                >
                  {errors[field]}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {result?.status === 'error' && (
        <div className="form-alert" role="alert">
          <strong>Not sent.</strong> {result.message} You can try again, or email{' '}
          <a href="mailto:hello@superscience.tech">hello@superscience.tech</a> directly.
        </div>
      )}

      <div className="form-grid">
        <IntakeField id={fieldId('name')} label="Name" required error={errors.name}>
          <input
            id={fieldId('name')}
            name="name"
            autoComplete="name"
            required
            aria-required="true"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={describe('name')}
            placeholder="Your name"
          />
        </IntakeField>
        <IntakeField id={fieldId('company')} label="Company">
          <input id={fieldId('company')} name="company" autoComplete="organization" placeholder="Company or organization" />
        </IntakeField>
        <IntakeField id={fieldId('email')} label="Email" required error={errors.email}>
          <input
            id={fieldId('email')}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            aria-required="true"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={describe('email')}
            placeholder="you@company.com"
          />
        </IntakeField>
        <IntakeField id={fieldId('type')} label="Project type" required error={errors.type}>
          <select
            id={fieldId('type')}
            name="type"
            defaultValue=""
            required
            aria-required="true"
            aria-invalid={errors.type ? true : undefined}
            aria-describedby={describe('type')}
          >
            <option value="" disabled>
              Select a type
            </option>
            {PROJECT_TYPES.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        </IntakeField>
        <IntakeField id={fieldId('industry')} label="Industry">
          <input id={fieldId('industry')} name="industry" placeholder="Your industry or context" />
        </IntakeField>
        <IntakeField id={fieldId('timeline')} label="Timeline">
          <input id={fieldId('timeline')} name="timeline" placeholder="For example, exploratory" />
        </IntakeField>
      </div>

      <IntakeField id={fieldId('problem')} label="Problem" required error={errors.problem}>
        <textarea
          id={fieldId('problem')}
          name="problem"
          rows={3}
          required
          aria-required="true"
          aria-invalid={errors.problem ? true : undefined}
          aria-describedby={describe('problem')}
          placeholder="What are you trying to solve?"
        />
      </IntakeField>
      <IntakeField id={fieldId('outcome')} label="Expected outcome">
        <textarea id={fieldId('outcome')} name="outcome" rows={2} placeholder="What would a useful result make possible?" />
      </IntakeField>
      <IntakeField id={fieldId('currentSystem')} label="Current system">
        <textarea id={fieldId('currentSystem')} name="currentSystem" rows={2} placeholder="What exists today?" />
      </IntakeField>
      <IntakeField id={fieldId('capabilities')} label="Required capabilities">
        <input id={fieldId('capabilities')} name="capabilities" placeholder="AI, software, cloud, research..." />
      </IntakeField>
      <IntakeField id={fieldId('budget')} label="Budget range">
        <input id={fieldId('budget')} name="budget" placeholder="Optional at this stage" />
      </IntakeField>
      <IntakeField id={fieldId('attachment')} label="Attachment" hint={ATTACHMENT_HINT} error={errors.attachment}>
        <input
          id={fieldId('attachment')}
          name="attachment"
          type="file"
          accept={ATTACHMENT_ACCEPT}
          aria-invalid={errors.attachment ? true : undefined}
          aria-describedby={describe('attachment', `${fieldId('attachment')}-hint`)}
        />
      </IntakeField>
      <IntakeField id={fieldId('additional')} label="Additional information">
        <textarea id={fieldId('additional')} name="additional" rows={2} placeholder="Anything else we should know?" />
      </IntakeField>

      <div className={errors.consent ? 'consent-field is-invalid' : 'consent-field'}>
        <input
          id={fieldId('consent')}
          name="consent"
          type="checkbox"
          required
          aria-required="true"
          aria-invalid={errors.consent ? true : undefined}
          aria-describedby={describe('consent')}
        />
        <label htmlFor={fieldId('consent')}>
          I agree that Super Science and Tech may use the information in this brief to respond to my project inquiry.{' '}
          <span className="required-mark" aria-hidden="true">*</span>
        </label>
        {errors.consent && <p className="field-error" id={`${fieldId('consent')}-error`}>{errors.consent}</p>}
      </div>

      <p className="form-next-step">
        <strong>After submission:</strong> Lead <span aria-hidden="true">{'->'}</span> Qualification{' '}
        <span aria-hidden="true">{'->'}</span> CRM <span aria-hidden="true">{'->'}</span> Discovery{' '}
        <span aria-hidden="true">{'->'}</span> Proposal
      </p>
      <Button type="submit" disabled={submitting} aria-busy={submitting || undefined} withArrow={!submitting}>
        {submitting ? 'Sending brief…' : 'Send project brief'}
      </Button>
    </form>
  )
}
