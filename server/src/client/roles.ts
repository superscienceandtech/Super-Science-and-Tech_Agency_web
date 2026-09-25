export const CLIENT_ROLE_KEYS = ['CLIENT_ADMIN', 'CLIENT_MEMBER', 'CLIENT_VIEWER'] as const
export type ClientRoleKey = (typeof CLIENT_ROLE_KEYS)[number]

export function isClientRoleKey(value: string): value is ClientRoleKey {
  return (CLIENT_ROLE_KEYS as readonly string[]).includes(value)
}
