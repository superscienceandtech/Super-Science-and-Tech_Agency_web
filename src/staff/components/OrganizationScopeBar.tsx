import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { useOrganizationScope } from '../scope/OrganizationScopeContext.ts'

/** Commercial records always belong to an organization, so that variant has no unassigned option. */
export function OrganizationScopeBar({ variant = 'crm' }: { variant?: 'crm' | 'commercial' }) {
  const { session } = useStaffAuth()
  const { organizationId, setOrganizationId } = useOrganizationScope()
  const organizations = session?.organizations ?? []
  const commercial = variant === 'commercial'
  const value = commercial && organizationId === 'unassigned' ? '' : organizationId
  return (
    <div className="staff-scope">
      <label htmlFor="staff-scope-select">Organization context</label>
      <select id="staff-scope-select" value={value} onChange={(event) => setOrganizationId(event.target.value)}>
        <option value="">{commercial ? 'All accessible organizations' : 'All accessible records'}</option>
        {commercial ? null : <option value="unassigned">Unassigned intake</option>}
        {organizations.map((organization) => (
          <option key={organization.id} value={organization.id}>
            {organization.name}
          </option>
        ))}
      </select>
      <p className="staff-meta">
        {commercial
          ? organizations.length === 0
            ? 'This account has no active organization membership, so no commercial records are visible.'
            : 'Filters the commercial views. The server still limits results to your active memberships.'
          : organizations.length === 0
            ? 'This account has no active organization membership, so only unassigned intake is visible.'
            : 'Filters the CRM views. The server still limits results to your active memberships.'}
      </p>
    </div>
  )
}
