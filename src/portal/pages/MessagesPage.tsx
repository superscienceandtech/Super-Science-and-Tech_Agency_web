import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { createConversation, listConversations } from '../api/resources.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { ConversationList } from '../components/ConversationList.tsx'
import { usePortalQuery } from '../hooks/usePortalQuery.ts'
import { userSafeError } from '../lib/errors.ts'
import { canCreateMessages } from '../lib/permissions.ts'
import { createConversationPayload, validateSubject } from '../lib/messageDraft.ts'

export function MessagesPage() {
  const { session, scopeKey } = useClientAuth()
  const navigate = useNavigate()
  const query = usePortalQuery(
    `conversations:${scopeKey}`,
    async () => (await listConversations()).data,
    (rows) => rows.length === 0,
  )
  const [subject, setSubject] = useState('')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const canCreate = canCreateMessages(session)

  const onCreate = async (event: FormEvent) => {
    event.preventDefault()
    const invalid = validateSubject(subject)
    if (invalid) {
      setFormError(invalid)
      return
    }
    setBusy(true)
    setFormError(null)
    const draft = subject
    try {
      const conversation = await createConversation(createConversationPayload(subject).subject)
      setSubject('')
      navigate(`/portal/messages/${conversation.id}`)
    } catch (caught) {
      setSubject(draft)
      setFormError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="portal-page">
      <PageMeta path="/portal/messages" />
      <p className="portal-kicker">Messages</p>
      <h1>Messages</h1>
      <p className="portal-lede">Conversations between your organization and Super Science and Tech.</p>
      {canCreate ? (
        <form className="portal-composer" onSubmit={(event) => void onCreate(event)}>
          <label htmlFor="new-conversation-subject">New conversation</label>
          <div className="portal-composer-row">
            <input
              id="new-conversation-subject"
              value={subject}
              maxLength={200}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Subject"
            />
            <button className="button button-small" type="submit" disabled={busy}>
              {busy ? 'Creating…' : 'Start conversation'}
            </button>
          </div>
          {formError ? (
            <p className="portal-inline-error" role="alert">
              {formError}
            </p>
          ) : null}
        </form>
      ) : null}
      {!session?.activeOrganization ? (
        <EmptyState title="No organization selected" body="Choose an organization to see its conversations." />
      ) : query.status === 'loading' ? (
        <LoadingState label="Loading conversations" />
      ) : query.status === 'error' ? (
        <ErrorState message={query.error ?? 'Conversations could not be loaded.'} onRetry={query.reload} />
      ) : query.status === 'empty' || !query.data ? (
        <EmptyState title="No conversations yet" body="There are no conversations for this organization." />
      ) : (
        <ConversationList conversations={query.data} />
      )}
    </section>
  )
}
