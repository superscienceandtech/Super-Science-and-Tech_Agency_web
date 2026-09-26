import { useCallback, useRef, useState } from 'react'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { StaffApiError, userSafeError } from '../lib/errors.ts'

export function useSubmit() {
  const { handleUnauthorized } = useStaffAuth()
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const submit = useCallback(
    async (action: () => Promise<unknown>, successMessage: string): Promise<boolean> => {
      if (busyRef.current) return false
      busyRef.current = true
      setBusy(true)
      setError(null)
      setSuccess(null)
      try {
        await action()
        setSuccess(successMessage)
        return true
      } catch (caught) {
        if (caught instanceof StaffApiError && caught.status === 401) handleUnauthorized()
        setError(userSafeError(caught))
        return false
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    },
    [handleUnauthorized],
  )

  const fail = useCallback((message: string) => {
    setSuccess(null)
    setError(message)
  }, [])

  const reset = useCallback(() => {
    setSuccess(null)
    setError(null)
  }, [])

  return { busy, error, success, submit, fail, reset }
}
