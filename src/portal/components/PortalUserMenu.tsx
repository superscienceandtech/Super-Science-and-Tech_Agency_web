import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useClientAuth } from '../auth/ClientAuthContext.ts'

export function PortalUserMenu() {
  const { session, logout } = useClientAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)

  if (!session) return null

  return (
    <div className="portal-user">
      <p className="portal-user-name">{session.name}</p>
      <p className="portal-user-email">{session.email}</p>
      <button
        className="button button-small"
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          await logout()
          navigate('/portal/login', { replace: true })
        }}
      >
        {busy ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
  )
}
