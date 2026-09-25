import type { FormEvent } from 'react'

type MessageComposerProps = {
  value: string
  busy: boolean
  error: string | null
  onChange: (value: string) => void
  onSubmit: (event: FormEvent) => void
}

export function MessageComposer({ value, busy, error, onChange, onSubmit }: MessageComposerProps) {
  return (
    <form className="portal-composer" onSubmit={onSubmit}>
      <label htmlFor="message-body">Reply</label>
      <textarea
        id="message-body"
        value={value}
        maxLength={10_000}
        rows={5}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <p className="portal-inline-error" role="alert">
          {error}
        </p>
      ) : null}
      <button className="button" type="submit" disabled={busy}>
        {busy ? 'Sending…' : 'Send message'}
      </button>
    </form>
  )
}
