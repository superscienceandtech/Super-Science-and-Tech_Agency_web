import { createContext, useContext } from 'react'

export type UnreadState = { unread: number; refresh: () => void }

export const StaffUnreadContext = createContext<UnreadState>({ unread: 0, refresh: () => {} })

export function useStaffUnread(): UnreadState {
  return useContext(StaffUnreadContext)
}
