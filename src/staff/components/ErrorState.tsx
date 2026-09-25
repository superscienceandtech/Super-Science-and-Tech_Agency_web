export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="staff-panel" role="alert">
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
