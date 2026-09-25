import type { ActivityType, LeadStatus } from '../types.ts'

export function formatDate(value: string | null | undefined): string {
  if (!value) return 'No date'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'No date'
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

export function leadStatusLabel(status: LeadStatus): string {
  return status.charAt(0) + status.slice(1).toLowerCase()
}

export function activityTypeLabel(type: ActivityType): string {
  if (type === 'STATUS_CHANGE') return 'Status change'
  return type.charAt(0) + type.slice(1).toLowerCase()
}

export function organizationLabel(
  organizationId: string | null,
  organizations: Array<{ id: string; name: string }>,
): string {
  if (!organizationId) return 'Unassigned intake'
  return organizations.find((organization) => organization.id === organizationId)?.name ?? 'Organization outside this session'
}
