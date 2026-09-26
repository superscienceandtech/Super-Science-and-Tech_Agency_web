import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { assignStaffRole, fetchStaffUser, removeStaffRole, updateStaffStatus } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { userSafeError } from '../lib/errors.ts'
import { formatDate } from '../lib/labels.ts'
import { canManageStaff } from '../lib/permissions.ts'
import type { StaffRole } from '../types.ts'

const ROLES: StaffRole[] = ['ADMIN', 'MANAGER', 'SALES', 'STAFF', 'VIEWER']

export function UserDetailPage() {
  const { id = '' } = useParams()
  const { session } = useStaffAuth()
  const user = useStaffQuery(`staff-user:${id}`, () => fetchStaffUser(id), () => false)
  const [role, setRole] = useState<StaffRole>('STAFF')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<null | { title: string; message: string; label: string; run: () => Promise<unknown> }>(null)
  const record = user.data

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    setConfirm(null)
    try {
      await action()
      user.reload()
    } catch (caught) {
      setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="staff-page">
      <PageMeta path={`/staff/users/${id}`} />
      <p className="staff-kicker">
        <Link to="/staff/users">Staff</Link>
      </p>
      {user.status === 'loading' ? <LoadingState label="Loading staff account" /> : null}
      {user.status === 'error' ? <ErrorState message={user.error ?? 'This account is not available.'} onRetry={user.reload} /> : null}
      {record ? (
        <>
          <h1>{record.displayName}</h1>
          <p>{record.email}</p>
          <p>
            <StatusBadge label={record.status === 'ACTIVE' ? 'Active' : 'Disabled'} /> Last sign-in{' '}
            {record.lastLoginAt ? formatDate(record.lastLoginAt) : 'never'}
          </p>
          {record.organizations ? (
            <>
              <h2>Organizations</h2>
              {record.organizations.length === 0 ? <p>No organization membership.</p> : null}
              <ul className="staff-list">
                {record.organizations.map((membership) => (
                  <li key={membership.organizationId} className="staff-list-item">
                    <strong>{membership.name}</strong>
                    <span>
                      {membership.slug} · <StatusBadge label={membership.accessible ? 'Active' : 'Disabled'} />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {record.permissions ? (
            <>
              <h2>Effective permissions</h2>
              <p className="staff-meta">Derived from the assigned roles. Permissions cannot be edited individually.</p>
              {record.permissions.length === 0 ? <p>No permissions.</p> : null}
              <ul className="staff-tag-list">
                {record.permissions.map((permission) => (
                  <li key={permission}>
                    <code>{permission}</code>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <h2>Roles</h2>
          {record.roles.length === 0 ? <p>No role is assigned.</p> : null}
          <ul className="staff-list">
            {record.roles.map((assigned) => (
              <li key={assigned}>
                <strong>{assigned}</strong>
                {canManageStaff(session) ? (
                  <button
                    className="button button-small"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirm({
                        title: `Remove ${assigned}?`,
                        message: 'The account keeps its other roles. The last active administrator cannot be removed.',
                        label: 'Remove role',
                        run: () => removeStaffRole(record.id, assigned),
                      })
                    }
                  >
                    Remove
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {canManageStaff(session) ? (
            <form
              className="staff-form"
              onSubmit={(event) => {
                event.preventDefault()
                setConfirm({
                  title: `Assign ${role}?`,
                  message: 'The role is added to this account. It does not grant organization membership.',
                  label: 'Assign role',
                  run: () => assignStaffRole(record.id, role),
                })
              }}
            >
              <h2>Assign a role</h2>
              <label htmlFor="staff-role">Role</label>
              <select id="staff-role" value={role} onChange={(event) => setRole(event.target.value as StaffRole)}>
                {ROLES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <button className="button button-small" type="submit" disabled={busy}>
                Assign role
              </button>
              <h2>Account status</h2>
              <button
                className="button button-small"
                type="button"
                disabled={busy}
                onClick={() =>
                  setConfirm({
                    title: record.status === 'ACTIVE' ? 'Disable this account?' : 'Enable this account?',
                    message:
                      record.status === 'ACTIVE'
                        ? 'The person will be signed out. You cannot disable your own account, and the last active administrator must remain.'
                        : 'The account can sign in again. Existing sessions are not restored.',
                    label: record.status === 'ACTIVE' ? 'Disable account' : 'Enable account',
                    run: () => updateStaffStatus(record.id, record.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'),
                  })
                }
              >
                {record.status === 'ACTIVE' ? 'Disable account' : 'Enable account'}
              </button>
            </form>
          ) : (
            <p>You can read this account. Changes require staff management permission.</p>
          )}
          {error ? <p role="alert">{error}</p> : null}
          <ConfirmDialog
            open={confirm !== null}
            title={confirm?.title ?? ''}
            message={confirm?.message ?? ''}
            confirmLabel={confirm?.label ?? 'Confirm'}
            onCancel={() => setConfirm(null)}
            onConfirm={() => {
              if (confirm) void run(confirm.run)
            }}
          />
        </>
      ) : null}
    </section>
  )
}
