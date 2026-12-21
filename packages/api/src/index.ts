import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { Env } from './env'
import { publicRoutes } from './routes/public'

const app = new Hono<{ Bindings: Env }>()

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

export default app
