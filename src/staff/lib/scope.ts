/**
 * The organization selector is a view filter only. The API intersects it with the
 * caller's active memberships, so an unknown value is dropped rather than sent.
 */
export function scopeSelection(selected: string, organizations: Array<{ id: string }>): string {
  if (selected === '' || selected === 'unassigned') return selected
  return organizations.some((organization) => organization.id === selected) ? selected : ''
}

export function scopeLabel(organizationId: string, organizations: Array<{ id: string; name: string }>): string {
  if (organizationId === '') return 'All accessible records'
  if (organizationId === 'unassigned') return 'Unassigned intake'
  return organizations.find((organization) => organization.id === organizationId)?.name ?? 'All accessible records'
}
