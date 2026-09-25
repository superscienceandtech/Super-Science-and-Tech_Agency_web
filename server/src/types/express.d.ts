declare namespace Express {
  interface Request {
    requestId?: string
    staff?: {
      id: string
      email: string
      displayName: string
      status: 'ACTIVE' | 'DISABLED'
    }
    staffSessionId?: string
    staffOrganizationIds?: string[]
    staffGrants?: {
      roles: Array<'ADMIN' | 'MANAGER' | 'SALES' | 'STAFF' | 'VIEWER'>
      permissions: string[]
    }
  }
}
