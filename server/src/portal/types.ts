export const PROJECT_STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export const MILESTONE_STATUSES = ['PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED'] as const
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number]

export const DOCUMENT_VISIBILITIES = ['INTERNAL', 'CLIENT'] as const
export type DocumentVisibility = (typeof DOCUMENT_VISIBILITIES)[number]

export const DOCUMENT_STATUSES = ['AVAILABLE', 'WITHDRAWN'] as const
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number]

export const CONVERSATION_STATUSES = ['OPEN', 'CLOSED'] as const
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number]

export const MESSAGE_SENDER_TYPES = ['CLIENT', 'STAFF'] as const
export type MessageSenderType = (typeof MESSAGE_SENDER_TYPES)[number]

export type Project = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string
  name: string
  slug: string
  description: string
  status: ProjectStatus
}

export type Milestone = {
  id: string
  createdAt: string
  updatedAt: string
  projectId: string
  title: string
  description: string
  status: MilestoneStatus
  position: number
  dueAt: string | null
  completedAt: string | null
}

export type ClientDocument = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string
  projectId: string | null
  name: string
  description: string
  mimeType: string | null
  sizeBytes: number | null
  storageKey: string | null
  contentSha256: string | null
  visibility: DocumentVisibility
  status: DocumentStatus
}

export type Conversation = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string
  subject: string
  status: ConversationStatus
}

export type Message = {
  id: string
  createdAt: string
  conversationId: string
  senderType: MessageSenderType
  senderId: string
  body: string
}

export type ProjectPublic = {
  id: string
  name: string
  slug: string
  description: string
  status: ProjectStatus
  createdAt: string
  updatedAt: string
  milestoneCount: number
}

export type MilestonePublic = {
  id: string
  projectId: string
  title: string
  description: string
  status: MilestoneStatus
  position: number
  dueAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export type DocumentPublic = {
  id: string
  projectId: string | null
  name: string
  description: string
  mimeType: string | null
  sizeBytes: number | null
  status: DocumentStatus
  createdAt: string
  updatedAt: string
}

export type ConversationPublic = {
  id: string
  subject: string
  status: ConversationStatus
  createdAt: string
  updatedAt: string
}

export type MessagePublic = {
  id: string
  conversationId: string
  senderType: MessageSenderType
  body: string
  createdAt: string
}

export type PageMeta = { page: number; limit: number; total: number }
