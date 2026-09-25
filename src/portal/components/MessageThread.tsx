import { formatDate } from '../lib/format.ts'
import type { Message } from '../types.ts'

type MessageThreadProps = {
  messages: Message[]
}

export function MessageThread({ messages }: MessageThreadProps) {
  return (
    <ol className="portal-messages">
      {messages.map((message) => (
        <li key={message.id} className={message.senderType === 'STAFF' ? 'is-staff' : 'is-client'}>
          <p className="portal-message-meta">
            <span>{message.senderType === 'STAFF' ? 'Agency' : 'You'}</span>
            <time dateTime={message.createdAt}>{formatDate(message.createdAt)}</time>
          </p>
          <p className="portal-message-body">{message.body}</p>
        </li>
      ))}
    </ol>
  )
}
