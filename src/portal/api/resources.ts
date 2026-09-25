import { portalBlob, portalForm, portalRequest, type PortalFetch } from './client.ts'
import type {
  ClientDocument,
  ClientSessionView,
  Conversation,
  ConversationDetail,
  Message,
  Milestone,
  PageMeta,
  Project,
} from '../types.ts'

type ListResponse<T> = { data: T[]; meta: PageMeta }
type ItemResponse<T> = { data: T }

export function fetchClientSession(fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<ClientSessionView>>('/api/v1/client/auth/me', { fetchFn }).then((body) => body.data)
}

export type ClientLoginResult =
  | { mfaRequired: true }
  | Pick<ClientSessionView, 'id' | 'email' | 'name' | 'status'>

export function loginClient(input: { email: string; password: string }, fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<ClientLoginResult>>('/api/v1/client/auth/login', {
    method: 'POST',
    body: input,
    fetchFn,
  })
}

export function verifyClientMfa(code: string, fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<Pick<ClientSessionView, 'id' | 'email' | 'name' | 'status'>>>(
    '/api/v1/client/auth/mfa/verify',
    { method: 'POST', body: { code }, fetchFn },
  )
}

export function requestPasswordReset(email: string, fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<{ status: string; message: string }>>('/api/v1/client/auth/password-reset/request', {
    method: 'POST',
    body: { email },
    fetchFn,
  })
}

export function confirmPasswordReset(input: { token: string; password: string }, fetchFn?: PortalFetch) {
  return portalRequest<void>('/api/v1/client/auth/password-reset/confirm', {
    method: 'POST',
    body: input,
    fetchFn,
  })
}

export function fetchMfaStatus(fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<{ enabled: boolean }>>('/api/v1/client/auth/mfa', { fetchFn }).then((body) => body.data)
}

export function beginMfaSetup(fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<{ manualKey: string; otpauthUrl: string }>>('/api/v1/client/auth/mfa/setup', {
    method: 'POST',
    fetchFn,
  }).then((body) => body.data)
}

export function enableMfa(code: string, fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<{ recoveryCodes: string[] }>>('/api/v1/client/auth/mfa/enable', {
    method: 'POST',
    body: { code },
    fetchFn,
  }).then((body) => body.data)
}

export function disableMfa(code: string, fetchFn?: PortalFetch) {
  return portalRequest<void>('/api/v1/client/auth/mfa/disable', { method: 'POST', body: { code }, fetchFn })
}

export function logoutClient(fetchFn?: PortalFetch) {
  return portalRequest<void>('/api/v1/client/auth/logout', { method: 'POST', fetchFn })
}

export function selectClientOrganization(organizationId: string, fetchFn?: PortalFetch) {
  return portalRequest<void>('/api/v1/client/auth/organization', {
    method: 'POST',
    body: { organizationId },
    fetchFn,
  })
}

export function listProjects(fetchFn?: PortalFetch) {
  return portalRequest<ListResponse<Project>>('/api/v1/client/projects', { fetchFn })
}

export function getProject(id: string, fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<Project>>(`/api/v1/client/projects/${id}`, { fetchFn }).then((body) => body.data)
}

export function listMilestones(projectId: string, fetchFn?: PortalFetch) {
  return portalRequest<ListResponse<Milestone>>(`/api/v1/client/projects/${projectId}/milestones`, { fetchFn })
}

export function listDocuments(fetchFn?: PortalFetch) {
  return portalRequest<ListResponse<ClientDocument>>('/api/v1/client/documents', { fetchFn })
}

export function uploadDocument(file: File, name: string, fetchFn?: PortalFetch) {
  const body = new FormData()
  body.set('file', file)
  if (name.trim()) body.set('name', name.trim())
  return portalForm<ItemResponse<ClientDocument>>('/api/v1/client/documents', body, fetchFn).then((result) => result.data)
}

export function downloadDocument(id: string, fetchFn?: PortalFetch) {
  return portalBlob(`/api/v1/client/documents/${id}/download`, fetchFn)
}

export function listConversations(fetchFn?: PortalFetch) {
  return portalRequest<ListResponse<Conversation>>('/api/v1/client/messages/conversations', { fetchFn })
}

export function getConversation(id: string, fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<ConversationDetail>>(`/api/v1/client/messages/conversations/${id}`, {
    fetchFn,
  }).then((body) => body.data)
}

export function createConversation(subject: string, fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<Conversation>>('/api/v1/client/messages/conversations', {
    method: 'POST',
    body: { subject },
    fetchFn,
  }).then((body) => body.data)
}

export function createMessage(conversationId: string, body: string, fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<Message>>(`/api/v1/client/messages/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: { body },
    fetchFn,
  }).then((body) => body.data)
}
