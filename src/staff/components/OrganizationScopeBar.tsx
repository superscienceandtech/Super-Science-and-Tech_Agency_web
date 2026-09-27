import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { useOrganizationScope } from '../scope/OrganizationScopeContext.ts'

type Variant = 'crm' | 'commercial' | 'analytics'

function hint(variant: Variant, hasMemberships: boolean): string {
  if (variant === 'commercial') {
    return hasMemberships
      ? 'Filters the commercial views. The server still limits results to your active memberships.'
      : 'This account has no active organization membership, so no commercial records are visible.'
  }
  if (variant === 'analytics') {
    return hasMemberships
      ? 'Filters analytics. The server only aggregates organizations you belong to. Unassigned intake applies to CRM figures only.'
      : 'This account has no active organization membership, so analytics only include unassigned CRM intake.'
  }
  return hasMemberships
    ? 'Filters the CRM views. The server still limits results to your active memberships.'
    : 'This account has no active organization membership, so only unassigned intake is visible.'
}

/** Commercial records always belong to an organization, so that variant has no unassigned option. */
export function OrganizationScopeBar({ variant = 'crm' }: { variant?: Variant }) {
  const { session } = useStaffAuth()
  const { organizationId, setOrganizationId } = useOrganizationScope()
  const organizations = session?.organizations ?? []
  const commercial = variant === 'commercial'
  const value = commercial && organizationId === 'unassigned' ? '' : organizationId
  return (
    <div className="staff-scope">
      <label htmlFor="staff-scope-select">Organization context</label>
      <select id="staff-scope-select" value={value} onChange={(event) => setOrganizationId(event.target.value)}>
        <option value="">{commercial || variant === 'analytics' ? 'All accessible organizations' : 'All accessible records'}</option>
        {commercial ? null : <option value="unassigned">Unassigned intake</option>}
        {organizations.map((organization) => (
          <option key={organization.id} value={organization.id}>
            {organization.name}
          </option>
        ))}
      </select>
      <p className="staff-meta">{hint(variant, organizations.length > 0)}</p>
    </div>
  )
}
