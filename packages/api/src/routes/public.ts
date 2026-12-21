import { Hono } from 'hono'
import type { Env } from '../env'
import { gate, type GateVariables } from '../middleware/gate'

export const publicRoutes = new Hono<{ Bindings: Env; Variables: GateVariables }>()

publicRoutes.use('*', gate)

publicRoutes.get('/boot', (c) => {
  const { id, name } = c.get('project')
  return c.json({ project: { id, name } })
})

publicRoutes.post('/threads', (c) => c.json({ error: 'not_implemented' }, 400))
