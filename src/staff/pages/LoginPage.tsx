import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { safeStaffReturnPath } from '../auth/paths.ts'
import { userSafeError } from '../lib/errors.ts'

export function LoginPage() {
  const { status, login } = useStaffAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const next = safeStaffReturnPath(params.get('next'))

  if (status === 'authenticated') return <Navigate to={next} replace />

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await login({ email, password })
      navigate(next, { replace: true })
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main id="main" className="staff-login" tabIndex={-1}>
      <PageMeta path="/staff/login" />
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <form className="staff-login-card" onSubmit={(event) => void onSubmit(event)}>
        <p className="staff-kicker">Staff workspace</p>
        <h1>Sign in</h1>
        <p className="staff-lede">Use your staff account. This is not the client portal.</p>
        <label htmlFor="staff-email">Email</label>
        <input id="staff-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="staff-password">Password</label>
        <input
          id="staff-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error ? (
          <p className="staff-inline-error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="button" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="staff-login-foot">
          <Link to="/">Back to the public site</Link>
        </p>
      </form>
    </main>
  )
}
