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
      permissions: Array<import('../auth/permissions.ts').Permission>
    }
    client?: {
      id: string
      email: string
      name: string
      status: 'ACTIVE' | 'DISABLED'
    }
    clientSessionId?: string
    clientOrganizationIds?: string[]
    clientActiveOrganizationId?: string | null
    clientGrants?: {
      roles: Array<'CLIENT_ADMIN' | 'CLIENT_MEMBER' | 'CLIENT_VIEWER'>
      permissions: Array<import('../client/permissions.ts').ClientPermission>
    }
  }
}
