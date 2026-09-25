type LoadingStateProps = {
  label?: string
}

export function LoadingState({ label = 'Loading' }: LoadingStateProps) {
  return (
    <div className="portal-state" role="status" aria-live="polite">
      <span className="portal-state-kicker">Please wait</span>
      <p>{label}…</p>
    </div>
  )
}
