export const MESSAGE_MAX_LENGTH = 10_000
export const SUBJECT_MAX_LENGTH = 200

export function normalizeDraft(value: string): string {
  return value.trim()
}

export function validateMessageBody(value: string): string | undefined {
  const body = normalizeDraft(value)
  if (!body) return 'Write a message before sending.'
  if (body.length > MESSAGE_MAX_LENGTH) return `Messages can be at most ${MESSAGE_MAX_LENGTH} characters.`
  return undefined
}

export function validateSubject(value: string): string | undefined {
  const subject = normalizeDraft(value)
  if (!subject) return 'Enter a subject.'
  if (subject.length > SUBJECT_MAX_LENGTH) return `Subjects can be at most ${SUBJECT_MAX_LENGTH} characters.`
  return undefined
}

export function createMessagePayload(body: string): { body: string } {
  return { body: normalizeDraft(body) }
}

export function createConversationPayload(subject: string): { subject: string } {
  return { subject: normalizeDraft(subject) }
}
