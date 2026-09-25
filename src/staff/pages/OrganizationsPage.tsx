import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchManagedOrganizations } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { canManageStaff } from '../lib/permissions.ts'

export function OrganizationsPage() {
  const { session } = useStaffAuth()
  const managed = useStaffQuery(
    'managed-organizations',
    () => (canManageStaff(session) ? fetchManagedOrganizations() : Promise.resolve([])),
    () => false,
  )
  const memberships = session?.organizations ?? []

  return (
    <section className="staff-page">
      <PageMeta path="/staff/organizations" />
      <p className="staff-kicker">Organizations</p>
      <h1>Organization scope</h1>
      <p className="staff-lede">
        CRM access follows organization membership. An administrator role does not add every organization. Disabled organizations are omitted from this membership list because they do not grant access.
      </p>
      <h2>Your memberships</h2>
      {memberships.length === 0 ? <p>This account has no active organization membership. Unassigned intake may still be visible.</p> : null}
      <ul className="staff-list">
        {memberships.map((organization) => (
          <li key={organization.id}>
            <strong>{organization.name}</strong>
            <span>
              {organization.slug} · <StatusBadge label="Active" />
            </span>
          </li>
        ))}
      </ul>
      {canManageStaff(session) ? (
        <>
          <h2>Directory</h2>
          <p>This directory is available because you can manage staff. It is not a switch that widens your CRM scope.</p>
          {managed.status === 'loading' ? <LoadingState label="Loading organizations" /> : null}
          {managed.status === 'error' ? (
            <ErrorState message={managed.error ?? 'Organizations could not be loaded.'} onRetry={managed.reload} />
          ) : null}
          <ul className="staff-list">
            {(managed.data ?? []).map((organization) => (
              <li key={organization.id}>
                <strong>{organization.name}</strong>
                <span>
                  {organization.slug} · <StatusBadge label={organization.status === 'DISABLED' ? 'Disabled' : 'Active'} />
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  )
}
