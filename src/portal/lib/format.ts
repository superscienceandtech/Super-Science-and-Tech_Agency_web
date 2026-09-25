import type { ConversationStatus, MilestoneStatus, ProjectStatus } from '../types.ts'

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

export function formatBytes(value: number | null | undefined): string {
  if (value === null || value === undefined || value < 0) return '—'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

export function formatMime(value: string | null | undefined): string {
  if (!value) return 'File'
  const leaf = value.split('/').pop() ?? value
  return leaf.toUpperCase()
}

export function projectStatusLabel(status: ProjectStatus): string {
  if (status === 'ON_HOLD') return 'On hold'
  return status.charAt(0) + status.slice(1).toLowerCase()
}

export function milestoneStatusLabel(status: MilestoneStatus): string {
  return status.charAt(0) + status.slice(1).toLowerCase()
}

export function conversationStatusLabel(status: ConversationStatus): string {
  return status.charAt(0) + status.slice(1).toLowerCase()
}
