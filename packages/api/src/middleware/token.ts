import { createMiddleware } from 'hono/factory'
import type { Env } from '../env'
import { type VerifiedToken, verifyToken } from '../services/tokens'

export type TokenVariables = { token: VerifiedToken }

export const requireToken = createMiddleware<{ Bindings: Env; Variables: TokenVariables }>(
  async (c, next) => {
    const ip = c.req.header('CF-Connecting-IP') ?? ''
    const { success } = await c.env.IP_LIMITER.limit({ key: ip })
    if (!success) return c.json({ error: 'rate_limited' }, 429)

    const verified = await verifyToken(c.env, c.req.header('Authorization') ?? '')
    if (!verified) return c.json({ error: 'invalid_token' }, 401)

    c.set('token', verified)
    await next()
  },
)
