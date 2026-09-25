import type { Request, Response } from 'express'
import type { AppEnv } from '../config/env.ts'
import type { Pool } from '../db/pool.ts'
import { authenticateStaffToken, loginStaff, logoutStaff } from '../auth/authService.ts'
import { resolveStaffGrants } from '../auth/authorization.ts'
import { listMembershipOrganizations } from '../services/organizationService.ts'
import { clearSessionCookie, readSessionToken, serializeSessionCookie } from '../auth/cookie.ts'
import { loginSchema } from '../auth/validation.ts'
import { toStaffPublic } from '../auth/domain.ts'
import { parseOrThrow } from '../validation/parse.ts'

export function authController(pool: Pool, env: AppEnv) {
  return {
    login: async (req: Request, res: Response) => {
      const input = parseOrThrow(loginSchema, req.body)
      const result = await loginStaff(pool, env, input, req.requestId)
      res.setHeader('Set-Cookie', serializeSessionCookie(env, result.token))
      res.status(200).json({ data: result.user })
    },
    logout: async (req: Request, res: Response) => {
      const token = readSessionToken(req.headers.cookie, env.AUTH_COOKIE_NAME)
      await logoutStaff(pool, env, token, req.requestId)
      res.setHeader('Set-Cookie', clearSessionCookie(env))
      res.status(204).end()
    },
    me: async (req: Request, res: Response) => {
      const token = readSessionToken(req.headers.cookie, env.AUTH_COOKIE_NAME)
      const { user } = await authenticateStaffToken(pool, env, token)
      const grants = await resolveStaffGrants(pool, user.id)
      const organizations = await listMembershipOrganizations(pool, user.id)
      res.json({
        data: {
          ...toStaffPublic(user),
          roles: grants.roles,
          permissions: grants.permissions,
          organizations: organizations.map((organization) => ({
            id: organization.id,
            name: organization.name,
            slug: organization.slug,
          })),
        },
      })
    },
  }
}
