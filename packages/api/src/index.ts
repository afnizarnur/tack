import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { Env } from './env'
import { requireToken, type TokenVariables } from './middleware/token'
import { publicRoutes } from './routes/public'

const app = new Hono<{ Bindings: Env; Variables: Partial<TokenVariables> }>()

app.get('/health', (c) => c.json({ ok: true }))

app.use(
  '/v1/*',
  cors({
    origin: (origin) => origin,
    allowHeaders: ['X-Stet-Key', 'X-Stet-Review', 'X-Stet-Device', 'Content-Type'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  }),
)
app.route('/v1', publicRoutes)

app.use('/admin/*', requireToken)
app.get('/admin/whoami', (c) => c.json({ ownerName: c.var.token?.ownerName }))

app.use('/mcp', requireToken)
app.all('/mcp', (c) => c.json({ error: 'not_implemented' }, 501))

export default app
