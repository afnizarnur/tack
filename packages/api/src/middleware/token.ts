import { createMiddleware } from 'hono/factory'
import type { Env } from '../env'
import { type VerifiedToken, verifyToken } from '../services/tokens'
import { HOST_WORKSPACE, isPaused } from '../services/workspaces'

export type TokenVariables = { token: VerifiedToken }

export const requireToken = createMiddleware<{ Bindings: Env; Variables: TokenVariables }>(
  async (c, next) => {
    const ip = c.req.header('CF-Connecting-IP') ?? ''
    const { success } = await c.env.IP_LIMITER.limit({ key: ip })
    if (!success) return c.json({ error: 'rate_limited' }, 429)

    const verified = await verifyToken(c.env, c.req.header('Authorization') ?? '')
    if (!verified) return c.json({ error: 'invalid_token' }, 401)

    // Invited spaces share the host's database, so one of them cannot use all of it.
    if (verified.workspaceId !== HOST_WORKSPACE) {
      const space = await c.env.SPACE_LIMITER.limit({ key: verified.workspaceId })
      if (!space.success) return c.json({ error: 'rate_limited' }, 429)
      if (await isPaused(c.env, verified.workspaceId)) {
        return c.json({ error: 'space_paused' }, 403)
      }
    }

    c.set('token', verified)
    await next()
  },
)
