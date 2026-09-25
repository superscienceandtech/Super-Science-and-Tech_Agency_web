import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { site } from '../../content/site.ts'
import { requestPasswordReset } from '../api/resources.ts'
import { userSafeError } from '../lib/errors.ts'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await requestPasswordReset(email.trim())
      setMessage(result.data.message)
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="portal-login">
      <PageMeta path="/portal/forgot-password" />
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
        <h1>Reset password</h1>
        <p>Enter the email on your client account. The response is the same whether or not that account exists.</p>
        <form onSubmit={(event) => void onSubmit(event)}>
          <label htmlFor="reset-email">Email</label>
          <input
            id="reset-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          {message ? <p role="status">{message}</p> : null}
          {error ? (
            <p className="portal-inline-error" role="alert">
              {error}
            </p>
          ) : null}
          <button className="button" type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
        <p className="portal-login-foot">
          <Link to="/portal/login">Back to sign in</Link>
        </p>
      </main>
    </div>
  )
}
