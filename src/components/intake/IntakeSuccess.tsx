import type { SubmitResult } from '../../lib/intake.ts'
import { Button } from '../ui/Button.tsx'
import { Eyebrow } from '../ui/Eyebrow.tsx'
import { TextLink } from '../ui/TextLink.tsx'

type IntakeSuccessProps = {
  result: Extract<SubmitResult, { status: 'sent' } | { status: 'mailto' }>
  titleId: string
  introId: string
  onClose: () => void
}

export function IntakeSuccess({ result, titleId, introId, onClose }: IntakeSuccessProps) {
  if (result.status === 'sent') {
    return (
      <div className="success-state">
        <span className="success-mark" aria-hidden="true">+</span>
        <Eyebrow>Inquiry received</Eyebrow>
        <h2 id={titleId}>
          Good problems <br />
          <em>start with context.</em>
        </h2>
        <p id={introId}>
          Your project inquiry has been received. The next step is qualification, then discovery and a proposal when there is a fit.
          {result.attachmentOmitted &&
            ' The file you selected was not transmitted. This service does not store attachments yet.'}
        </p>
        <TextLink type="button" onClick={onClose} withArrow>
          Close
        </TextLink>
      </div>
    )
  }

  return (
    <div className="success-state">
      <span className="success-mark" aria-hidden="true">+</span>
      <Eyebrow>Brief prepared / not yet sent</Eyebrow>
      <h2 id={titleId}>
        One more step <br />
        <em>to send it.</em>
      </h2>
      <p id={introId}>
        This site is not connected to a submission service yet, so nothing has been sent to a server.
        Your brief has been placed into an email draft addressed to us. Open it and press send in your email app.
        {result.attachmentOmitted && ' Email drafts cannot include the file you selected; please attach it manually.'}
      </p>
      <div className="fallback-actions">
        <Button href={result.href} withArrow>
          Open email draft
        </Button>
        <TextLink type="button" onClick={onClose} withArrow>
          Close without sending
        </TextLink>
      </div>
    </div>
  )
}
