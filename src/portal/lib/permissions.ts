import type { ClientPermission, ClientSessionView } from '../types.ts'

export function hasPermission(session: ClientSessionView | null, permission: ClientPermission): boolean {
  return Boolean(session?.permissions.includes(permission))
}

export function canCreateMessages(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.messages.create')
}

export function canReadProjects(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.projects.read')
}

export function canReadDocuments(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.documents.read')
}

export function canUploadDocuments(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.documents.upload')
}

export function canReadMessages(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.messages.read')
}

export function canReadCommercial(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.commercial.read')
}

export function canReadProposals(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.proposals.read')
}

export function canReadContracts(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.contracts.read')
}

export function canReadInvoices(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.invoices.read')
}

export function canReadPayments(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.payments.read')
}

export function canReadSupport(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.support.read')
}

export function canCreateSupport(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.support.create')
}

export function canReplySupport(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.support.reply')
}

export function canReadAnalytics(session: ClientSessionView | null): boolean {
  return hasPermission(session, 'portal.analytics.read')
}

type PortalLink = { to: string; label: string; end?: boolean; permission?: ClientPermission }

/** Navigation hint only. Every portal endpoint checks the permission again on the server. */
export function visiblePortalLinks(session: ClientSessionView | null, links: readonly PortalLink[]): PortalLink[] {
  return links.filter((link) => !link.permission || hasPermission(session, link.permission))
}
