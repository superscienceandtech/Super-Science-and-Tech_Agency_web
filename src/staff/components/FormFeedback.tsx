export function FormFeedback({ error, success }: { error: string | null; success: string | null }) {
  return (
    <>
      {error ? (
        <p className="staff-inline-error" role="alert">
          {error}
        </p>
      ) : null}
      <p className="staff-success" role="status">
        {success ?? ''}
      </p>
    </>
  )
}
