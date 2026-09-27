import { createContext, useContext } from 'react'

export type UnreadState = { unread: number; refresh: () => void }

export const PortalUnreadContext = createContext<UnreadState>({ unread: 0, refresh: () => {} })

export function usePortalUnread(): UnreadState {
  return useContext(PortalUnreadContext)
}
