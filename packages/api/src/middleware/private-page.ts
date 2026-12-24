import { createMiddleware } from 'hono/factory'
import type { Env } from '../env'

export const privatePage = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  c.header('Cache-Control', 'no-store')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('X-Frame-Options', 'DENY')
  const { success } = await c.env.IP_LIMITER.limit({ key: c.req.header('CF-Connecting-IP') ?? '' })
  if (!success) return c.text('Too many tries. Wait a minute and try again.', 429)
  await next()
})
