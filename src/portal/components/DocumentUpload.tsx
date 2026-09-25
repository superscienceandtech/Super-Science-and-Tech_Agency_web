import { useRef, useState, type FormEvent } from 'react'
import { uploadDocument } from '../api/resources.ts'
import { PortalApiError, userSafeError } from '../lib/errors.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'

type DocumentUploadProps = {
  onUploaded: () => void
}

export function DocumentUpload({ onUploaded }: DocumentUploadProps) {
  const { handleUnauthorized } = useClientAuth()
  const inputRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const file = inputRef.current?.files?.[0]
    if (!file || busy) {
      setError('Choose a file to upload.')
      return
    }
    setBusy(true)
    setError(null)
    setStatus('Uploading…')
    try {
      await uploadDocument(file, name)
      setStatus('Upload complete.')
      setName('')
      if (inputRef.current) inputRef.current.value = ''
      onUploaded()
    } catch (caught) {
      setStatus(null)
      if (caught instanceof PortalApiError && caught.status === 401) handleUnauthorized()
      else setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="portal-composer" onSubmit={(event) => void onSubmit(event)}>
      <label htmlFor="document-file">Upload a document</label>
      <input id="document-file" ref={inputRef} type="file" disabled={busy} />
      <label htmlFor="document-name">Display name</label>
      <input id="document-name" value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
      <button className="button button-small" type="submit" disabled={busy} aria-busy={busy}>
        {busy ? 'Uploading…' : 'Upload'}
      </button>
      {status ? <p role="status">{status}</p> : null}
      {error ? (
        <p className="portal-inline-error" role="alert">
          {error} You can correct the file and try again.
        </p>
      ) : null}
    </form>
  )
}
