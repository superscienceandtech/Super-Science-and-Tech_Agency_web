import type {
  ClientDocument,
  Conversation,
  ConversationPublic,
  DocumentPublic,
  Message,
  MessagePublic,
  Milestone,
  MilestonePublic,
  Project,
  ProjectPublic,
} from './types.ts'

export function toProjectPublic(project: Project & { milestoneCount: number }): ProjectPublic {
  return {
    id: project.id,
    name: project.name,
    slug: project.slug,
    description: project.description,
    status: project.status,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    milestoneCount: project.milestoneCount,
  }
}

export function toMilestonePublic(milestone: Milestone): MilestonePublic {
  return {
    id: milestone.id,
    projectId: milestone.projectId,
    title: milestone.title,
    description: milestone.description,
    status: milestone.status,
    position: milestone.position,
    dueAt: milestone.dueAt,
    completedAt: milestone.completedAt,
    createdAt: milestone.createdAt,
    updatedAt: milestone.updatedAt,
  }
}

export function toDocumentPublic(document: ClientDocument): DocumentPublic {
  return {
    id: document.id,
    projectId: document.projectId,
    name: document.name,
    description: document.description,
    mimeType: document.mimeType,
    sizeBytes: document.sizeBytes,
    status: document.status,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

export function toConversationPublic(conversation: Conversation): ConversationPublic {
  return {
    id: conversation.id,
    subject: conversation.subject,
    status: conversation.status,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
  }
}

export function toMessagePublic(message: Message): MessagePublic {
  return {
    id: message.id,
    conversationId: message.conversationId,
    senderType: message.senderType,
    body: message.body,
    createdAt: message.createdAt,
  }
}
