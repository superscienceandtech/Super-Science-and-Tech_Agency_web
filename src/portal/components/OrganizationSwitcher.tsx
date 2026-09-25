import { useState } from 'react'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { userSafeError } from '../lib/errors.ts'

export function OrganizationSwitcher() {
  const { session, switchOrganization } = useClientAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const organizations = session?.organizations.filter((org) => org.status !== 'DISABLED') ?? []
  const activeId = session?.activeOrganization?.id ?? ''

  if (organizations.length === 0) {
    return <p className="portal-org-empty">No active organization is available.</p>
  }

  if (organizations.length === 1) {
    return <p className="portal-org-name">{organizations[0].name}</p>
  }

  return (
    <div className="portal-org">
      <label className="portal-org-label" htmlFor="portal-organization">
        Organization
      </label>
      <select
        id="portal-organization"
        value={activeId}
        disabled={busy}
        onChange={async (event) => {
          const next = event.target.value
          if (!next || next === activeId) return
          setBusy(true)
          setError(null)
          try {
            await switchOrganization(next)
          } catch (caught) {
            setError(userSafeError(caught))
          } finally {
            setBusy(false)
          }
        }}
      >
        {!activeId ? <option value="">Select an organization</option> : null}
        {organizations.map((organization) => (
          <option key={organization.id} value={organization.id}>
            {organization.name}
          </option>
        ))}
      </select>
      {error ? <p className="portal-inline-error">{error}</p> : null}
    </div>
  )
}
