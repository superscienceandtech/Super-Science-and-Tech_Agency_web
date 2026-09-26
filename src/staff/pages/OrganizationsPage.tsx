import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { fetchManagedOrganizations, fetchMyOrganizations } from '../api/resources.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { canManageStaff } from '../lib/permissions.ts'

export function OrganizationsPage() {
  const { session } = useStaffAuth()
  const memberships = useStaffQuery('my-organizations', fetchMyOrganizations, (rows) => rows.length === 0)
  const managed = useStaffQuery(
    'managed-organizations',
    () => (canManageStaff(session) ? fetchManagedOrganizations() : Promise.resolve([])),
    () => false,
  )

  return (
    <section className="staff-page">
      <PageMeta path="/staff/organizations" />
      <p className="staff-kicker">Organizations</p>
      <h1>Organization scope</h1>
      <p className="staff-lede">
        CRM access follows organization membership. The administrator role does not add every organization. A disabled
        organization stays listed here but grants no access.
      </p>
      <h2>Your memberships</h2>
      {memberships.status === 'loading' ? <LoadingState label="Loading memberships" /> : null}
      {memberships.status === 'error' ? (
        <ErrorState message={memberships.error ?? 'Memberships could not be loaded.'} onRetry={memberships.reload} />
      ) : null}
      {memberships.status === 'empty' ? (
        <EmptyState
          title="No memberships"
          message="This account has no organization membership. Only unassigned intake is visible in the CRM."
        />
      ) : null}
      <ul className="staff-list">
        {(memberships.data ?? []).map((membership) => (
          <li key={membership.organizationId} className="staff-list-item">
            <strong>{membership.name}</strong>
            <span>
              {membership.slug} · <StatusBadge label={membership.accessible ? 'Active' : 'Disabled'} />
            </span>
            <span className="staff-meta">
              {membership.accessible
                ? 'Records in this organization are visible to you.'
                : 'This organization is disabled. Its records are not visible until it is re-enabled.'}
            </span>
          </li>
        ))}
      </ul>
      {canManageStaff(session) ? (
        <>
          <h2>Directory</h2>
          <p>This directory is shown because you can manage staff. It does not widen your CRM scope.</p>
          {managed.status === 'loading' ? <LoadingState label="Loading organizations" /> : null}
          {managed.status === 'error' ? (
            <ErrorState message={managed.error ?? 'Organizations could not be loaded.'} onRetry={managed.reload} />
          ) : null}
          <ul className="staff-list">
            {(managed.data ?? []).map((organization) => (
              <li key={organization.id} className="staff-list-item">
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
