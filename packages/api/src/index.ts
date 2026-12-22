import { createLegacyMcpHandler } from 'agents/mcp'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import type { Env } from './env'
import { createServer } from './mcp'
import { requireToken, type TokenVariables } from './middleware/token'
import { publicRoutes } from './routes/public'

const app = new Hono<{ Bindings: Env; Variables: Partial<TokenVariables> }>()

app.get('/health', (c) => c.json({ ok: true }))

app.use(
  '/v1/*',
  cors({
    origin: (origin) => origin,
    allowHeaders: ['X-Stet-Key', 'X-Stet-Review', 'X-Stet-Device', 'Content-Type'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  }),
)
app.use(
  '/v1/*',
  bodyLimit({
    maxSize: 64 * 1024,
    onError: (c) => c.json({ error: 'payload_too_large' }, 413),
  }),
)
app.route('/v1', publicRoutes)

app.use('/admin/*', requireToken)
app.get('/admin/whoami', (c) => c.json({ ownerName: c.var.token?.ownerName }))

app.use('/mcp', requireToken)
app.all('/mcp', (c) => {
  const token = c.var.token
  if (!token) return c.json({ error: 'invalid_token' }, 401)
  const baseUrl = new URL(c.req.url).origin
  const server = createServer({ env: c.env, token, baseUrl })
  const handle = createLegacyMcpHandler(server)
  return handle(c.req.raw, c.env, c.executionCtx as unknown as Parameters<typeof handle>[2])
})

app.onError((error, c) => {
  console.error(error)
  return c.json({ error: 'internal_error' }, 500)
})

export default app
