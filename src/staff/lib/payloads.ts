import type { LeadStatus } from '../types.ts'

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
