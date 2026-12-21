import { env } from 'cloudflare:workers'
import { expect, test } from 'vitest'
import { call } from './helpers'

test('health responds and the default workspace exists', async () => {
  const res = await call('/health')
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ ok: true })
  const row = await env.DB.prepare("select id from workspaces where id = 'default'").first()
  expect(row).toEqual({ id: 'default' })
})
