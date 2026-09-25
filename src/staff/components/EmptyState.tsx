export function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <div className="staff-panel">
      <h2>{title}</h2>
      <p>{message}</p>
    </div>
  )
}
