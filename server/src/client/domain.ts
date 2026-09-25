export const CLIENT_STATUSES = ['ACTIVE', 'DISABLED'] as const
export type ClientStatus = (typeof CLIENT_STATUSES)[number]

export type ClientUser = {
  id: string
  createdAt: string
  updatedAt: string
  email: string
  name: string
  passwordHash: string
  status: ClientStatus
  lastLoginAt: string | null
}

export type ClientPublic = {
  id: string
  email: string
  name: string
  status: ClientStatus
}

export type ClientSession = {
  id: string
  clientUserId: string
  tokenHash: string
  createdAt: string
  expiresAt: string
  lastSeenAt: string
  revokedAt: string | null
  activeOrganizationId: string | null
}

export type ClientOrganizationMembership = {
  organizationId: string
  name: string
  slug: string
  status: 'ACTIVE' | 'DISABLED'
  role: string
}

export function normalizeClientEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function toClientPublic(user: ClientUser): ClientPublic {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    status: user.status,
  }
}
