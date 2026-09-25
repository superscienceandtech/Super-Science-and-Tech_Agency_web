import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { site } from '../../content/site.ts'
import { confirmPasswordReset } from '../api/resources.ts'
import { userSafeError } from '../lib/errors.ts'

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await confirmPasswordReset({ token, password })
      navigate('/portal/login', { replace: true })
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="portal-login">
      <PageMeta path="/portal/reset-password" />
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
        <h1>Choose a new password</h1>
        <p>Use 12 to 128 characters. Existing client sessions are signed out after a successful reset.</p>
        {!token ? <p role="alert">This reset link is missing a token.</p> : null}
        <form onSubmit={(event) => void onSubmit(event)}>
          <label htmlFor="new-password">New password</label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          {error ? (
            <p className="portal-inline-error" role="alert">
              {error}
            </p>
          ) : null}
          <button className="button" type="submit" disabled={busy || !token}>
            {busy ? 'Saving…' : 'Update password'}
          </button>
        </form>
        <p className="portal-login-foot">
          <Link to="/portal/login">Back to sign in</Link>
        </p>
      </main>
    </div>
  )
}
