export const STAFF_STATUSES = ['ACTIVE', 'DISABLED'] as const
export type StaffStatus = (typeof STAFF_STATUSES)[number]

export type StaffUser = {
  id: string
  createdAt: string
  updatedAt: string
  email: string
  passwordHash: string
  displayName: string
  status: StaffStatus
  lastLoginAt: string | null
}

export type StaffPublic = {
  id: string
  email: string
  displayName: string
  status: StaffStatus
}

export type StaffDirectoryEntry = {
  id: string
  email: string
  displayName: string
  status: StaffStatus
  createdAt: string
  updatedAt: string
  lastLoginAt: string | null
  roles: string[]
}

export type StaffSession = {
  id: string
  staffUserId: string
  tokenHash: string
  createdAt: string
  expiresAt: string
  lastSeenAt: string
  revokedAt: string | null
}

export function normalizeStaffEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function toStaffPublic(user: StaffUser): StaffPublic {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    status: user.status,
  }
}
