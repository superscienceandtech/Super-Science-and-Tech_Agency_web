export type ClientPermission =
  | 'portal.profile.read'
  | 'portal.organizations.read'
  | 'portal.projects.read'
  | 'portal.documents.read'
  | 'portal.documents.upload'
  | 'portal.messages.read'
  | 'portal.messages.create'
  | 'portal.commercial.read'
  | 'portal.proposals.read'
  | 'portal.contracts.read'
  | 'portal.invoices.read'
  | 'portal.payments.read'
  | 'portal.support.read'
  | 'portal.support.create'
  | 'portal.support.reply'
  | 'portal.support.update'
  | 'portal.analytics.read'

export type ClientOrganization = {
  id: string
  name: string
  slug: string
  status?: 'ACTIVE' | 'DISABLED'
}

export type ClientSessionView = {
  id: string
  email: string
  name: string
  status: 'ACTIVE' | 'DISABLED'
  organizations: ClientOrganization[]
  activeOrganization: Pick<ClientOrganization, 'id' | 'name' | 'slug'> | null
  roles: string[]
  permissions: string[]
}

export type ProjectStatus = 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED'
export type MilestoneStatus = 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED'
export type DocumentStatus = 'AVAILABLE' | 'WITHDRAWN'
export type ConversationStatus = 'OPEN' | 'CLOSED'
export type MessageSenderType = 'CLIENT' | 'STAFF'

export type PageMeta = {
  page: number
  limit: number
  total: number
}

export type Project = {
  id: string
  name: string
  slug: string
  description: string
  status: ProjectStatus
  createdAt: string
  updatedAt: string
  milestoneCount: number
}

export type Milestone = {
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

export type ClientDocument = {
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

export type Conversation = {
  id: string
  subject: string
  status: ConversationStatus
  createdAt: string
  updatedAt: string
}

export type Message = {
  id: string
  conversationId: string
  senderType: MessageSenderType
  body: string
  createdAt: string
}

export type ConversationDetail = Conversation & {
  messages: Message[]
}

export type ApiErrorBody = {
  error?: {
    code?: string
    message?: string
  }
}
