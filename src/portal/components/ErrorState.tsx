type ErrorStateProps = {
  message: string
  onRetry?: () => void
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div className="portal-state portal-state-error" role="alert">
      <h2>Unable to load this view</h2>
      <p>{message}</p>
      {onRetry ? (
        <button className="button button-small" type="button" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  )
}
