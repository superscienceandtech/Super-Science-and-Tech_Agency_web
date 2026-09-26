import type { ActivityType, LeadStatus } from '../types.ts'

export const LEAD_STATUSES: readonly LeadStatus[] = ['NEW', 'CONTACTED', 'QUALIFIED', 'DISCOVERY', 'PROPOSAL', 'WON', 'LOST']

export const ACTIVITY_TYPES: readonly ActivityType[] = ['NOTE', 'EMAIL', 'CALL', 'MEETING', 'STATUS_CHANGE']

export function assignmentPayload(ownerId: string) {
  return { ownerId: ownerId === '' ? null : ownerId }
}

const STAFF_ACTIVITY_TYPES = ['NOTE', 'EMAIL', 'CALL', 'MEETING'] as const

export type StaffActivityType = (typeof STAFF_ACTIVITY_TYPES)[number]

export function isStaffActivityType(value: string): value is StaffActivityType {
  return (STAFF_ACTIVITY_TYPES as readonly string[]).includes(value)
}

export function activityCreatePayload(input: { type: StaffActivityType; description: string }) {
  return { type: input.type, description: input.description.trim() }
}

export function leadStatusPayload(status: LeadStatus) {
  return { status }
}

export function organizationIdForCreate(organizations: Array<{ id: string }>, selected: string): string | undefined {
  if (organizations.length === 1) return undefined
  return selected || undefined
}
