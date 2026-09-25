import type { Request, Response } from 'express'
import type { AppEnv } from '../config/env.ts'
import type { Pool } from '../db/pool.ts'
import { clearClientSessionCookie, readSessionToken, serializeClientSessionCookie } from '../auth/cookie.ts'
import {
  authenticateClientToken,
  loginClient,
  logoutClient,
  resolveClientContext,
  selectClientOrganization,
} from '../client/clientAuthService.ts'
import { listClientMemberships } from '../client/clientAuthRepository.ts'
import { clientLoginSchema, selectClientOrganizationSchema } from '../client/validation.ts'
import { toClientPublic } from '../client/domain.ts'
import { parseOrThrow } from '../validation/parse.ts'
import { unauthorizedError } from '../validation/errors.ts'

function publicOrganization(membership: { organizationId: string; name: string; slug: string; status: string; role: string }) {
  return {
    id: membership.organizationId,
    name: membership.name,
    slug: membership.slug,
    status: membership.status,
    role: membership.role,
  }
}

export function clientAuthController(pool: Pool, env: AppEnv) {
  return {
    login: async (req: Request, res: Response) => {
      const input = parseOrThrow(clientLoginSchema, req.body)
      const result = await loginClient(pool, env, input, req.requestId)
      res.setHeader('Set-Cookie', serializeClientSessionCookie(env, result.token))
      res.status(200).json({ data: result.user })
    },
    logout: async (req: Request, res: Response) => {
      const token = readSessionToken(req.headers.cookie, env.AUTH_CLIENT_COOKIE_NAME)
      await logoutClient(pool, env, token, req.requestId)
      res.setHeader('Set-Cookie', clearClientSessionCookie(env))
      res.status(204).end()
    },
    me: async (req: Request, res: Response) => {
      const token = readSessionToken(req.headers.cookie, env.AUTH_CLIENT_COOKIE_NAME)
      const { user, session } = await authenticateClientToken(pool, env, token)
      const context = await resolveClientContext(pool, user, session)
      res.json({
        data: {
          ...toClientPublic(user),
          organizations: context.memberships.map((membership) => ({
            id: membership.organizationId,
            name: membership.name,
            slug: membership.slug,
            status: membership.status,
          })),
          activeOrganization: context.activeOrganization
            ? {
                id: context.activeOrganization.organizationId,
                name: context.activeOrganization.name,
                slug: context.activeOrganization.slug,
              }
            : null,
          roles: context.grants.roles,
          permissions: context.grants.permissions,
        },
      })
    },
    selectOrganization: async (req: Request, res: Response) => {
      if (!req.client || !req.clientSessionId) throw unauthorizedError()
      const input = parseOrThrow(selectClientOrganizationSchema, req.body)
      await selectClientOrganization(pool, req.clientSessionId, req.client.id, input.organizationId, req.requestId)
      res.status(204).end()
    },
    listOrganizations: async (req: Request, res: Response) => {
      if (!req.client) throw unauthorizedError()
      const memberships = await listClientMemberships(pool, req.client.id)
      res.json({
        data: memberships.filter((membership) => membership.status === 'ACTIVE').map(publicOrganization),
      })
    },
    profile: async (req: Request, res: Response) => {
      if (!req.client) throw unauthorizedError()
      res.json({
        data: {
          id: req.client.id,
          email: req.client.email,
          name: req.client.name,
          status: req.client.status,
        },
      })
    },
  }
}
