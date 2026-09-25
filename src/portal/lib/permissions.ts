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
