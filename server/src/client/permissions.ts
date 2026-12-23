export const CLIENT_PERMISSIONS = [
  'portal.profile.read',
  'portal.organizations.read',
  'portal.projects.read',
  'portal.documents.read',
  'portal.documents.upload',
  'portal.messages.read',
  'portal.messages.create',
  'portal.commercial.read',
  'portal.proposals.read',
  'portal.contracts.read',
  'portal.invoices.read',
  'portal.payments.read',
  'portal.support.read',
  'portal.support.create',
  'portal.support.reply',
  'portal.support.update',
  'portal.analytics.read',
] as const
export type ClientPermission = (typeof CLIENT_PERMISSIONS)[number]

export function isClientPermission(value: string): value is ClientPermission {
  return (CLIENT_PERMISSIONS as readonly string[]).includes(value)
}
