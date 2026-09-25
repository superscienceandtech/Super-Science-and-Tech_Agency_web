import { Link } from 'react-router'
import { conversationStatusLabel, formatDate } from '../lib/format.ts'
import type { Conversation } from '../types.ts'
import { StatusBadge } from './StatusBadge.tsx'

type ConversationListProps = {
  conversations: Conversation[]
}

export function ConversationList({ conversations }: ConversationListProps) {
  return (
    <ul className="portal-card-list">
      {conversations.map((conversation) => (
        <li key={conversation.id} className="portal-card">
          <div className="portal-card-head">
            <h2>
              <Link to={`/portal/messages/${conversation.id}`}>{conversation.subject}</Link>
            </h2>
            <StatusBadge
              label={conversationStatusLabel(conversation.status)}
              tone={conversation.status === 'OPEN' ? 'active' : 'neutral'}
            />
          </div>
          <p className="portal-meta">Updated {formatDate(conversation.updatedAt)}</p>
        </li>
      ))}
    </ul>
  )
}
