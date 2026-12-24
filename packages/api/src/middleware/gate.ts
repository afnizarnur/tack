import { originAllowed } from '@tack/shared'
import { createMiddleware } from 'hono/factory'
import type { Env } from '../env'
import { getProjectByKey, type ProjectRow } from '../services/projects'
import { findViewer, type Viewer } from '../services/sessions'
import { isPaused } from '../services/workspaces'

export type GateVariables = { project: ProjectRow; deviceId: string; viewer: Viewer | null }

const SESSION_PATH = '/v1/session'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ])
  const x = new Uint8Array(da)
  const y = new Uint8Array(db)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

export const gate = createMiddleware<{ Bindings: Env; Variables: GateVariables }>(
  async (c, next) => {
    const ip = c.req.header('CF-Connecting-IP') ?? ''
    const ipLimit = await c.env.IP_LIMITER.limit({ key: ip })
    if (!ipLimit.success) return c.json({ error: 'rate_limited' }, 429)

    const key = c.req.header('X-Tack-Key') ?? ''
    const project = key ? await getProjectByKey(c.env, key) : null
    if (!project) return c.json({ error: 'unknown_project' }, 404)

    const review = c.req.header('X-Tack-Review') ?? ''
    if (!review || !(await safeEqual(review, project.reviewCode))) {
      return c.json({ error: 'review_code_required' }, 401)
    }

    if (await isPaused(c.env, project.workspaceId)) return c.json({ error: 'space_paused' }, 403)

    const deviceId = (c.req.header('X-Tack-Device') ?? '').toLowerCase()
    if (!UUID.test(deviceId)) return c.json({ error: 'device_required' }, 400)

    const origin = c.req.header('Origin')
    const viewer = await findViewer(
      c.env,
      c.req.header('X-Tack-Session-Key') ?? '',
      project,
      origin,
    )
    if (c.req.method !== 'GET') {
      if (!origin || !originAllowed(origin, project.allowedOrigins)) {
        return c.json({ error: 'origin_not_allowed' }, 403)
      }
      const { success } = await c.env.WRITE_LIMITER.limit({
        key: viewer ? `user|${project.workspaceId}|${viewer.userId}` : `${deviceId}|${ip}`,
      })
      if (!success) return c.json({ error: 'rate_limited' }, 429)
      if (new URL(c.req.url).pathname !== SESSION_PATH) {
        if (!viewer) return c.json({ error: 'sign_in_required' }, 403)
        if (viewer.isBlocked) return c.json({ error: 'blocked' }, 403)
      }
    }

    c.set('project', project)
    c.set('deviceId', deviceId)
    c.set('viewer', viewer)
    await next()
  },
)
