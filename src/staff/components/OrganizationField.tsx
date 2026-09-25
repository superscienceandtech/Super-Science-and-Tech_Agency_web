import type { StaffOrganization } from '../types.ts'

export function OrganizationField({
  organizations,
  value,
  onChange,
}: {
  organizations: StaffOrganization[]
  value: string
  onChange: (value: string) => void
}) {
  if (organizations.length <= 1) return null
  return (
    <>
      <label htmlFor="staff-organization">Organization</label>
      <select id="staff-organization" value={value} onChange={(event) => onChange(event.target.value)} required>
        <option value="">Select an organization</option>
        {organizations.map((organization) => (
          <option key={organization.id} value={organization.id}>
            {organization.name}
          </option>
        ))}
      </select>
      <p className="staff-meta">Only organizations in your membership can be selected. The server checks this again.</p>
    </>
  )
}

