import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { useOrganizationScope } from '../scope/OrganizationScopeContext.ts'

export function OrganizationScopeBar() {
  const { session } = useStaffAuth()
  const { organizationId, setOrganizationId } = useOrganizationScope()
  const organizations = session?.organizations ?? []
  return (
    <div className="staff-scope">
      <label htmlFor="staff-scope-select">Organization context</label>
      <select id="staff-scope-select" value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}>
        <option value="">All accessible records</option>
        <option value="unassigned">Unassigned intake</option>
        {organizations.map((organization) => (
          <option key={organization.id} value={organization.id}>
            {organization.name}
          </option>
        ))}
      </select>
      <p className="staff-meta">
        {organizations.length === 0
          ? 'This account has no active organization membership, so only unassigned intake is visible.'
          : 'Filters the CRM views. The server still limits results to your active memberships.'}
      </p>
    </div>
  )
}
