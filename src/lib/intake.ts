/**
 * Project intake: typed brief model, client-side validation and submission.
 *
 * Honesty rules enforced here:
 * - A brief is only reported as `sent` after an HTTP 2xx from a configured endpoint.
 * - With no endpoint configured, the brief is never claimed to be received; the caller
 *   gets a `mailto` fallback that the visitor has to send themselves.
 * - Client-side file checks are a convenience for the visitor, not a security control.
 *   Any future backend must validate type, size and content again.
 */

export const PROJECT_TYPES = [
  'Software',
  'AI',
  'SaaS',
  'Automation',
  'Cybersecurity',
  'Research',
  'Consulting',
  'Other',
] as const

export type ProjectType = (typeof PROJECT_TYPES)[number]

export type ProjectBrief = {
  name: string
  company: string
  email: string
  type: ProjectType | ''
  industry: string
  timeline: string
  problem: string
  outcome: string
  currentSystem: string
  capabilities: string
  budget: string
  attachment: File | null
  additional: string
  consent: boolean
}

export type BriefField = keyof ProjectBrief

export type BriefErrors = Partial<Record<BriefField, string>>

export const FIELD_ORDER: BriefField[] = [
  'name',
  'company',
  'email',
  'type',
  'industry',
  'timeline',
  'problem',
  'outcome',
  'currentSystem',
  'capabilities',
  'budget',
  'attachment',
  'additional',
  'consent',
]

/** Attachment limits. Mirror these on the server when one exists. */
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024
export const ATTACHMENT_ACCEPT_EXTENSIONS = ['.pdf', '.doc', '.docx', '.txt', '.md', '.png', '.jpg', '.jpeg'] as const
export const ATTACHMENT_ACCEPT = ATTACHMENT_ACCEPT_EXTENSIONS.join(',')
export const ATTACHMENT_HINT = `PDF, Word, text, Markdown, PNG or JPEG. Up to ${ATTACHMENT_MAX_BYTES / (1024 * 1024)} MB. This check happens in your browser only. Attachments are currently not transmitted or stored.`

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isProjectType(value: string): value is ProjectType {
  return (PROJECT_TYPES as readonly string[]).includes(value)
}

export function validateAttachment(file: File | null): string | undefined {
  if (!file || file.size === 0) return undefined
  const lowerName = file.name.toLowerCase()
  const hasAllowedExtension = ATTACHMENT_ACCEPT_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
  if (!hasAllowedExtension) return `That file type is not accepted. ${ATTACHMENT_HINT}`
  if (file.size > ATTACHMENT_MAX_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1)
    return `That file is ${sizeMb} MB. ${ATTACHMENT_HINT}`
  }
  return undefined
}

export function validateBrief(brief: ProjectBrief): BriefErrors {
  const errors: BriefErrors = {}
  if (!brief.name.trim()) errors.name = 'Enter your name.'
  if (!brief.email.trim()) errors.email = 'Enter an email address so we can reply.'
  else if (!EMAIL_PATTERN.test(brief.email.trim())) errors.email = 'Enter a valid email address, for example you@company.com.'
  if (!brief.type) errors.type = 'Select the project type that fits best.'
  if (!brief.problem.trim()) errors.problem = 'Describe the problem you are trying to solve.'
  const attachmentError = validateAttachment(brief.attachment)
  if (attachmentError) errors.attachment = attachmentError
  if (!brief.consent) errors.consent = 'Confirm that we may use this information to respond to your inquiry.'
  return errors
}

export function isHoneypotFilled(form: HTMLFormElement): boolean {
  const value = new FormData(form).get('website')
  return typeof value === 'string' && value.trim() !== ''
}

export function briefFromForm(form: HTMLFormElement): ProjectBrief {
  const data = new FormData(form)
  const text = (key: string) => {
    const value = data.get(key)
    return typeof value === 'string' ? value : ''
  }
  const file = data.get('attachment')
  const rawType = text('type')
  return {
    name: text('name'),
    company: text('company'),
    email: text('email'),
    type: isProjectType(rawType) ? rawType : '',
    industry: text('industry'),
    timeline: text('timeline'),
    problem: text('problem'),
    outcome: text('outcome'),
    currentSystem: text('currentSystem'),
    capabilities: text('capabilities'),
    budget: text('budget'),
    attachment: file instanceof File && file.size > 0 ? file : null,
    additional: text('additional'),
    consent: data.get('consent') === 'on',
  }
}

export type SubmitResult =
  /** A configured endpoint confirmed receipt with a 2xx response. */
  | { status: 'sent'; attachmentOmitted: boolean }
  /** No endpoint is configured. Nothing left the browser; the visitor can send it by email. */
  | { status: 'mailto'; href: string; attachmentOmitted: boolean }
  /** The endpoint rejected the request or the network failed. Nothing was recorded. */
  | { status: 'error'; message: string }

export type SubmitDeps = {
  fetchFn?: typeof fetch
  endpoint?: string | undefined
}

export const INTAKE_EMAIL = 'hello@superscience.tech'

export function getIntakeEndpoint(): string | undefined {
  const env = import.meta.env as ImportMetaEnv | undefined
  const value = env?.VITE_INTAKE_ENDPOINT
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function briefToInquiryPayload(brief: ProjectBrief, extras: { sourceUrl?: string; formStartedAt?: number } = {}) {
  return {
    name: brief.name.trim(),
    email: brief.email.trim(),
    company: brief.company.trim() || undefined,
    projectType: brief.type,
    industry: brief.industry.trim() || undefined,
    timeline: brief.timeline.trim() || undefined,
    problem: brief.problem,
    outcome: brief.outcome.trim() || undefined,
    currentSystem: brief.currentSystem.trim() || undefined,
    capabilities: brief.capabilities.trim() || undefined,
    budget: brief.budget.trim() || undefined,
    additional: brief.additional.trim() || undefined,
    consent: brief.consent,
    source: 'website' as const,
    sourceUrl: extras.sourceUrl,
    formStartedAt: extras.formStartedAt,
    website: '',
  }
}

function briefToMailto(brief: ProjectBrief): string {
  const lines = [
    `Name: ${brief.name}`,
    `Company: ${brief.company}`,
    `Email: ${brief.email}`,
    `Project type: ${brief.type}`,
    `Industry: ${brief.industry}`,
    `Timeline: ${brief.timeline}`,
    '',
    'Problem:',
    brief.problem,
    '',
    'Expected outcome:',
    brief.outcome,
    '',
    'Current system:',
    brief.currentSystem,
    '',
    `Required capabilities: ${brief.capabilities}`,
    `Budget range: ${brief.budget}`,
    '',
    'Additional information:',
    brief.additional,
  ]
  if (brief.attachment) lines.push('', `Attachment to add manually: ${brief.attachment.name}`)
  const subject = `Project brief: ${brief.type || 'Inquiry'} — ${brief.name}`
  return `mailto:${INTAKE_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`
}

export async function submitBrief(brief: ProjectBrief, deps: SubmitDeps = {}): Promise<SubmitResult> {
  const endpoint = deps.endpoint !== undefined ? deps.endpoint : getIntakeEndpoint()

  if (!endpoint) {
    return { status: 'mailto', href: briefToMailto(brief), attachmentOmitted: brief.attachment !== null }
  }

  const formStartedAt = Number(typeof document !== 'undefined' ? document.querySelector<HTMLInputElement>('input[name="formStartedAt"]')?.value : '')
  const sourceUrl = typeof window !== 'undefined' ? window.location.href : undefined
  const fetchFn = deps.fetchFn ?? fetch

  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(
        briefToInquiryPayload(brief, {
          sourceUrl,
          formStartedAt: Number.isFinite(formStartedAt) && formStartedAt > 0 ? formStartedAt : undefined,
        }),
      ),
    })
    if (response.ok) return { status: 'sent', attachmentOmitted: brief.attachment !== null }
    let message = `The submission service responded with status ${response.status}. Your brief was not recorded.`
    try {
      const payload = (await response.json()) as { error?: { message?: string } }
      if (payload.error?.message) message = `${payload.error.message} Your brief was not recorded.`
    } catch {
      /* keep default */
    }
    return { status: 'error', message }
  } catch {
    return {
      status: 'error',
      message: 'The submission service could not be reached. Your brief was not recorded.',
    }
  }
}
