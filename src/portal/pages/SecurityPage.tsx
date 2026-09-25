import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { beginMfaSetup, disableMfa, enableMfa, fetchMfaStatus } from '../api/resources.ts'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { usePortalQuery } from '../hooks/usePortalQuery.ts'
import { userSafeError } from '../lib/errors.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'

export function SecurityPage() {
  const { scopeKey } = useClientAuth()
  const status = usePortalQuery(`mfa:${scopeKey}`, () => fetchMfaStatus(), () => false)
  const [setup, setSetup] = useState<{ manualKey: string; otpauthUrl: string } | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = async () => {
    setBusy(true)
    setError(null)
    try {
      setSetup(await beginMfaSetup())
      setCodes(null)
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  const onEnable = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await enableMfa(code.trim())
      setCodes(result.recoveryCodes)
      setSetup(null)
      setCode('')
      status.reload()
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  const onDisable = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await disableMfa(code.trim())
      setCode('')
      setCodes(null)
      status.reload()
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="portal-page">
      <PageMeta path="/portal/security" />
      <p className="portal-kicker">Security</p>
      <h1>Account security</h1>
      <p className="portal-lede">
        Password reset and authenticator-app MFA for this client account. Recovery codes are shown once.
      </p>
      <p>
        <Link to="/portal/forgot-password">Reset password</Link>
      </p>
      {status.status === 'loading' ? <LoadingState label="Loading security settings" /> : null}
      {status.status === 'error' ? (
        <ErrorState message={status.error ?? 'Security settings could not be loaded.'} onRetry={status.reload} />
      ) : null}
      {status.data ? (
        <p>
          Authenticator MFA is <strong>{status.data.enabled ? 'on' : 'off'}</strong>.
        </p>
      ) : null}
      {status.data && !status.data.enabled ? (
        <button className="button button-small" type="button" onClick={() => void start()} disabled={busy}>
          {busy ? 'Preparing…' : 'Set up MFA'}
        </button>
      ) : null}
      {setup ? (
        <form className="portal-composer" onSubmit={(event) => void onEnable(event)}>
          <p>Add this key to an authenticator app, then enter the current 6-digit code.</p>
          <p>
            <code>{setup.manualKey}</code>
          </p>
          <label htmlFor="mfa-enable-code">Authentication code</label>
          <input id="mfa-enable-code" value={code} onChange={(event) => setCode(event.target.value)} required />
          <button className="button button-small" type="submit" disabled={busy}>
            {busy ? 'Checking…' : 'Enable MFA'}
          </button>
        </form>
      ) : null}
      {codes ? (
        <div role="status">
          <h2>Recovery codes</h2>
          <p>Save these now. Each code works once.</p>
          <ul>
            {codes.map((value) => (
              <li key={value}>
                <code>{value}</code>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {status.data?.enabled ? (
        <form className="portal-composer" onSubmit={(event) => void onDisable(event)}>
          <label htmlFor="mfa-disable-code">Code to turn MFA off</label>
          <input id="mfa-disable-code" value={code} onChange={(event) => setCode(event.target.value)} required />
          <button className="button button-small" type="submit" disabled={busy}>
            {busy ? 'Checking…' : 'Turn MFA off'}
          </button>
        </form>
      ) : null}
      {error ? (
        <p className="portal-inline-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  )
}
