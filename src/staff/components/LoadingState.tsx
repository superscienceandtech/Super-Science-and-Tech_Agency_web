export function LoadingState({ label }: { label: string }) {
  return (
    <p className="staff-status" role="status">
      {label} …
    </p>
  )
}
