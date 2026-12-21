import { Kind, NewThreadInput } from '@stet/shared'
import { Hono } from 'hono'
import type { Env } from '../env'
import { type GateVariables, gate } from '../middleware/gate'
import { findDeviceAuthor } from '../services/authors'
import { createThread, getThread, listThreads, type ThreadFilter } from '../services/threads'

export const publicRoutes = new Hono<{ Bindings: Env; Variables: GateVariables }>()

publicRoutes.use('*', gate)

publicRoutes.get('/boot', async (c) => {
  const { id, name } = c.get('project')
  const author = await findDeviceAuthor(c.env, id, c.get('deviceId'))
  return c.json({ project: { id, name }, author })
})

publicRoutes.post('/threads', async (c) => {
  const body = await c.req.json().catch(() => undefined)
  const parsed = NewThreadInput.safeParse(body)
  if (!parsed.success) return c.json({ error: 'invalid_input', issues: parsed.error.issues }, 400)

  const thread = await createThread(
    c.env,
    c.get('project'),
    { kind: 'device', deviceId: c.get('deviceId'), name: parsed.data.authorName },
    parsed.data,
  )
  return c.json(thread, 201)
})

publicRoutes.get('/threads', async (c) => {
  const { status, path, kind } = c.req.query()
  const filter: ThreadFilter = {}
  if (status !== undefined) {
    if (status !== 'open' && status !== 'resolved' && status !== 'all') {
      return c.json({ error: 'invalid_input' }, 400)
    }
    filter.status = status
  }
  if (kind !== undefined) {
    const parsed = Kind.safeParse(kind)
    if (!parsed.success) return c.json({ error: 'invalid_input' }, 400)
    filter.kind = parsed.data
  }
  if (path) filter.pagePath = path
  return c.json({ threads: await listThreads(c.env, c.get('project').id, filter) })
})

publicRoutes.get('/threads/:id', async (c) => {
  const project = c.get('project')
  const viewer = await findDeviceAuthor(c.env, project.id, c.get('deviceId'))
  const thread = await getThread(
    c.env,
    project.id,
    c.req.param('id'),
    viewer ? { authorId: viewer.id } : undefined,
  )
  if (!thread) return c.json({ error: 'not_found' }, 404)
  return c.json(thread)
})
