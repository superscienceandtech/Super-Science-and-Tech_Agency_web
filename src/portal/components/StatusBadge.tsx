type StatusBadgeProps = {
  label: string
  tone?: 'neutral' | 'active' | 'done' | 'hold' | 'stop'
}

export function StatusBadge({ label, tone = 'neutral' }: StatusBadgeProps) {
  return <span className={`portal-status portal-status-${tone}`}>{label}</span>
}
