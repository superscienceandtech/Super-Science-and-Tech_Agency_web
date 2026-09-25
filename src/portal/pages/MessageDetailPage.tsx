import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { createMessage, getConversation } from '../api/resources.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { MessageComposer } from '../components/MessageComposer.tsx'
import { MessageThread } from '../components/MessageThread.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { usePortalQuery } from '../hooks/usePortalQuery.ts'
import { userSafeError } from '../lib/errors.ts'
import { conversationStatusLabel } from '../lib/format.ts'
import { createMessagePayload, validateMessageBody } from '../lib/messageDraft.ts'
import { canCreateMessages } from '../lib/permissions.ts'
import type { Message } from '../types.ts'

export function MessageDetailPage() {
  const { id = '' } = useParams()
  const { session, scopeKey } = useClientAuth()
  const query = usePortalQuery(`conversation:${scopeKey}:${id}`, () => getConversation(id), () => false)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [sent, setSent] = useState<Message[]>([])
  const canCreate = canCreateMessages(session)
  const threadKey = `${scopeKey}:${id}`
  const [activeThread, setActiveThread] = useState(threadKey)
  if (activeThread !== threadKey) {
    setActiveThread(threadKey)
    setSent([])
    setBody('')
    setFormError(null)
  }

  const onSend = async (event: FormEvent) => {
    event.preventDefault()
    const invalid = validateMessageBody(body)
    if (invalid) {
      setFormError(invalid)
      return
    }
    setBusy(true)
    setFormError(null)
    const draft = body
    try {
      const message = await createMessage(id, createMessagePayload(body).body)
      setSent((current) => [...current, message])
      setBody('')
    } catch (caught) {
      setBody(draft)
      setFormError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  const messages = [...(query.data?.messages ?? []), ...sent]

  return (
    <section className="portal-page">
      <PageMeta path={`/portal/messages/${id}`} />
      <p className="portal-kicker">
        <Link to="/portal/messages">Messages</Link>
      </p>
      {!session?.activeOrganization ? (
        <EmptyState title="No organization selected" body="Choose an organization to view this conversation." />
      ) : query.status === 'loading' ? (
        <LoadingState label="Loading conversation" />
      ) : query.status === 'error' ? (
        <ErrorState message={query.error ?? 'This conversation is not available.'} onRetry={query.reload} />
      ) : !query.data ? (
        <EmptyState title="Conversation not available" body="This conversation is not available in the current organization." />
      ) : (
        <>
          <div className="portal-card-head">
            <h1>{query.data.subject}</h1>
            <StatusBadge
              label={conversationStatusLabel(query.data.status)}
              tone={query.data.status === 'OPEN' ? 'active' : 'neutral'}
            />
          </div>
          <MessageThread messages={messages} />
          {canCreate ? (
            <MessageComposer
              value={body}
              busy={busy}
              error={formError}
              onChange={setBody}
              onSubmit={(event) => void onSend(event)}
            />
          ) : (
            <p className="portal-meta">Your role can read this conversation but cannot send messages.</p>
          )}
        </>
      )}
    </section>
  )
}
