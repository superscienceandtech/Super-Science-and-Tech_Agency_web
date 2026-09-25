import { useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { site } from '../../content/site.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { safePortalReturnPath } from '../auth/paths.ts'
import { PortalApiError, userSafeError } from '../lib/errors.ts'
import { LoadingState } from '../components/LoadingState.tsx'

export function LoginPage() {
  const { status, login, verifyMfa } = useClientAuth()
  const [params] = useSearchParams()
  const next = safePortalReturnPath(params.get('next'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [mfaRequired, setMfaRequired] = useState(false)
  const [code, setCode] = useState('')

  if (status === 'loading') return <LoadingState label="Checking your session" />
  if (status === 'authenticated') return <Navigate to={next} replace />

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (mfaRequired) {
        await verifyMfa(code.trim())
        return
      }
      const result = await login({ email: email.trim(), password })
      if (result === 'mfa') setMfaRequired(true)
    } catch (caught) {
      setError(
        caught instanceof PortalApiError && caught.status === 401
          ? 'Invalid email or password.'
          : userSafeError(caught),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="portal-login">
      <PageMeta path="/portal/login" />
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="portal-login-brand">
        <Link className="wordmark" to="/" aria-label={`${site.name} home`}>
          <span className="mark" aria-hidden="true">
            S
          </span>
          <span>
            SUPER SCIENCE
            <br />
            <b>+ TECH</b>
          </span>
        </Link>
      </header>
      <main id="main" className="portal-login-card" tabIndex={-1}>
        <p className="portal-kicker">Client portal</p>
        <h1>Sign in</h1>
        <p>Use the client account issued by Super Science and Tech. This is not the staff CRM.</p>
        <form onSubmit={(event) => void onSubmit(event)} noValidate>
          <label htmlFor="portal-email">Email</label>
          <input
            id="portal-email"
            name="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          {mfaRequired ? (
            <>
              <label htmlFor="portal-mfa">Authentication code</label>
              <input
                id="portal-mfa"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                required
              />
            </>
          ) : (
            <>
              <label htmlFor="portal-password">Password</label>
              <input
                id="portal-password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </>
          )}
          {error ? (
            <p className="portal-inline-error" role="alert">
              {error}
            </p>
          ) : null}
          <button className="button" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : mfaRequired ? 'Verify code' : 'Sign in'}
          </button>
        </form>
        <p className="portal-login-foot">
          <Link to="/portal/forgot-password">Forgot password</Link>
          {' · '}
          <Link to="/">Back to the public site</Link>
        </p>
      </main>
    </div>
  )
}
