import { portalBlob, portalRequest, type PortalFetch } from './client.ts'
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

export function loginClient(input: { email: string; password: string }, fetchFn?: PortalFetch) {
  return portalRequest<ItemResponse<Pick<ClientSessionView, 'id' | 'email' | 'name' | 'status'>>>(
    '/api/v1/client/auth/login',
    { method: 'POST', body: input, fetchFn },
  )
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
