import { createLegacyMcpHandler } from 'agents/mcp'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { z } from 'zod'
import type { Env } from './env'
import { loggable, ServiceError } from './lib/errors'
import { createServer } from './mcp'
import { requireToken, type TokenVariables } from './middleware/token'
import { adminRoutes } from './routes/admin'
import { authRoutes } from './routes/auth'
import { inviteRoutes } from './routes/invite'
import { privacyPage } from './routes/privacy'
import { publicRoutes } from './routes/public'
import { termsPage } from './routes/terms'
import { createProject, listProjects, withSetup } from './services/projects'
import { sendWaiting } from './services/slack'
import { countStars } from './services/stars'

const NewProjectInput = z.object({
  name: z.string(),
  allowedOrigins: z.array(z.string()).optional(),
  address: z.string().optional(),
})

const app = new Hono<{ Bindings: Env; Variables: TokenVariables }>()

app.get('/health', (c) => c.json({ ok: true }))
app.get('/stars', async (c) => {
  const stars = await countStars(new URL(c.req.url).origin, c.env.TACK_STARS)
  c.header('Cache-Control', `public, max-age=${stars === null ? 300 : 3600}`)
  return c.json({ stars })
})
app.get('/privacy', privacyPage)
app.get('/terms', termsPage)

app.use(
  '/v1/*',
  cors({
    origin: (origin) => origin,
    allowHeaders: [
      'X-Tack-Key',
      'X-Tack-Review',
      'X-Tack-Device',
      'X-Tack-Session-Key',
      'Content-Type',
    ],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  }),
)
const smallBody = bodyLimit({
  maxSize: 64 * 1024,
  onError: (c) => c.json({ error: 'payload_too_large' }, 413),
})
app.use('/v1/*', smallBody)
app.route('/v1', publicRoutes)
app.route('/auth', authRoutes)
app.route('/invite', inviteRoutes)

// The host's page. It has to come first, because everything else under /admin wants a token.
app.route('/admin', adminRoutes)
app.get('/admin/', (c) => c.redirect('/admin'))

app.use('/admin/*', requireToken, smallBody)
app.get('/admin/whoami', (c) => c.json({ ownerName: c.var.token?.ownerName }))

app.get('/admin/projects', async (c) => {
  const baseUrl = new URL(c.req.url).origin
  const projects = await listProjects(c.env, c.var.token.workspaceId)
  return c.json({ projects: projects.map((project) => withSetup(project, baseUrl)) })
})
app.post('/admin/projects', async (c) => {
  const parsed = NewProjectInput.safeParse(await c.req.json().catch(() => undefined))
  if (!parsed.success) return c.json({ error: 'invalid_input', issues: parsed.error.issues }, 400)
  const project = await createProject(c.env, c.var.token.workspaceId, parsed.data)
  return c.json(withSetup(project, new URL(c.req.url).origin), 201)
})

app.use('/mcp', requireToken, smallBody)
app.all('/mcp', async (c) => {
  const token = c.var.token
  if (!token) return c.json({ error: 'invalid_token' }, 401)
  // The rate limits count requests, and a batch would hide many calls in one.
  const body = await c.req.raw
    .clone()
    .json()
    .catch(() => undefined)
  if (Array.isArray(body)) return c.json({ error: 'invalid_input' }, 400)
  const baseUrl = new URL(c.req.url).origin
  const server = createServer({ env: c.env, token, baseUrl })
  const handle = createLegacyMcpHandler(server)
  return handle(c.req.raw, c.env, c.executionCtx as unknown as Parameters<typeof handle>[2])
})

app.onError((error, c) => {
  if (error instanceof ServiceError) return c.json({ error: error.code }, error.status)
  console.error(loggable(error))
  return c.json({ error: 'internal_error' }, 500)
})

export default {
  fetch: app.fetch,
  /** Every minute, see "triggers" in wrangler.jsonc. */
  scheduled: (_controller, env) => sendWaiting(env, Date.now()),
} satisfies ExportedHandler<Env>
