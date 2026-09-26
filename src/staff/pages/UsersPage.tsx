import { useState } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchStaffUsers } from '../api/resources.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { Pager } from '../components/Pager.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { formatDate } from '../lib/labels.ts'
import { STAFF_PAGE_SIZE } from '../lib/paging.ts'

export function UsersPage() {
  const [page, setPage] = useState(1)
  const users = useStaffQuery(`staff:${page}`, () => fetchStaffUsers(page, STAFF_PAGE_SIZE), (result) => result.data.length === 0)

  return (
    <section className="staff-page">
      <PageMeta path="/staff/users" />
      <p className="staff-kicker">Staff</p>
      <h1>Staff accounts</h1>
      {users.status === 'loading' ? <LoadingState label="Loading staff" /> : null}
      {users.status === 'error' ? <ErrorState message={users.error ?? 'Staff could not be loaded.'} onRetry={users.reload} /> : null}
      {users.status === 'empty' ? <EmptyState title="No staff" message="No staff accounts are available on this page." /> : null}
      <ul className="staff-list">
        {(users.data?.data ?? []).map((user) => (
          <li key={user.id}>
            <Link to={`/staff/users/${user.id}`}>
              <strong>{user.displayName}</strong>
              <span>{user.email}</span>
              <span>
                <StatusBadge label={user.status === 'ACTIVE' ? 'Active' : 'Disabled'} /> {user.roles.join(', ') || 'No role'} ·
                Last sign-in {user.lastLoginAt ? formatDate(user.lastLoginAt) : 'never'}
              </span>
              {user.organizations ? (
                <span className="staff-meta">
                  {user.organizations.length === 0
                    ? 'No organization membership'
                    : user.organizations
                        .map((membership) => (membership.accessible ? membership.name : `${membership.name} (disabled)`))
                        .join(', ')}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      {users.data ? <Pager meta={users.data.meta} onPage={setPage} label="Staff" /> : null}
    </section>
  )
}
