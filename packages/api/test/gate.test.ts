import { env } from 'cloudflare:workers'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import type { Env } from '../src/env'
import { type GateVariables, gate } from '../src/middleware/gate'
import { call, headersFor, seedProject } from './helpers'

async function setup() {
  const p = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
  const h: Record<string, string> = {
    'X-Tack-Key': p.key,
    'X-Tack-Review': p.reviewCode,
    'X-Tack-Device': crypto.randomUUID(),
    Origin: 'https://proto.pages.dev',
    'CF-Connecting-IP': crypto.randomUUID(),
  }
  return { p, h }
}

const post = (h: Record<string, string>) =>
  call('/v1/threads', { method: 'POST', headers: h, body: '{}' })

describe('gate', () => {
  it('lets a valid request through and returns the project', async () => {
    const { p, h } = await setup()
    const res = await call('/v1/boot', { headers: h })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      project: { id: p.id, name: 'Test project' },
      me: null,
      signIn: 'unavailable',
    })
  })

  it('rejects an unknown project key', async () => {
    const { h } = await setup()
    const res = await call('/v1/boot', { headers: { ...h, 'X-Tack-Key': 'pk_nope' } })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'unknown_project' })
  })

  it('rejects a missing key', async () => {
    const { h } = await setup()
    const { 'X-Tack-Key': _k, ...rest } = h
    expect((await call('/v1/boot', { headers: rest })).status).toBe(404)
  })

  it('rejects an empty, wrong or missing review code', async () => {
    const { h } = await setup()
    for (const review of ['', 'wrong']) {
      const res = await call('/v1/boot', { headers: { ...h, 'X-Tack-Review': review } })
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'review_code_required' })
    }
    const { 'X-Tack-Review': _r, ...rest } = h
    expect((await call('/v1/boot', { headers: rest })).status).toBe(401)
  })

  it('requires a device id', async () => {
    const { h } = await setup()
    const { 'X-Tack-Device': _d, ...rest } = h
    const res = await call('/v1/boot', { headers: rest })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'device_required' })
    expect((await call('/v1/boot', { headers: { ...h, 'X-Tack-Device': '' } })).status).toBe(400)
  })

  it('treats a device id in two cases as one browser', async () => {
    const { p } = await setup()
    const device = crypto.randomUUID()
    let seen = ''
    const app = new Hono<{ Bindings: Env; Variables: GateVariables }>()
    app.use('*', gate)
    app.get('/', (c) => {
      seen = c.get('deviceId')
      return c.body(null, 204)
    })
    const headers = headersFor(p, { device: device.toUpperCase() })
    expect((await app.request('/', { headers }, env)).status).toBe(204)
    expect(seen).toBe(device)
  })

  it('checks origin on writes only', async () => {
    const { h } = await setup()
    const evil = { ...h, Origin: 'https://evil.com' }
    expect((await call('/v1/boot', { headers: evil })).status).toBe(200)
    const res = await post(evil)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'origin_not_allowed' })
    const { Origin: _o, ...noOrigin } = h
    expect((await post(noOrigin)).status).toBe(403)
    const signedOut = await post(h)
    expect(await signedOut.json()).toEqual({ error: 'sign_in_required' })
  })

  it('answers preflight before the gate', async () => {
    const pre = await call('/v1/threads', {
      method: 'OPTIONS',
      headers: { Origin: 'https://proto.pages.dev', 'Access-Control-Request-Method': 'POST' },
    })
    expect(pre.status).toBeLessThan(300)
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe('https://proto.pages.dev')
    const allowed = pre.headers.get('Access-Control-Allow-Headers') ?? ''
    for (const name of ['X-Tack-Key', 'X-Tack-Review', 'X-Tack-Device', 'Content-Type']) {
      expect(allowed.toLowerCase()).toContain(name.toLowerCase())
    }
  })

  it('adds CORS headers to gate errors', async () => {
    const res = await call('/v1/boot', { headers: { Origin: 'https://proto.pages.dev' } })
    expect(res.status).toBe(404)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://proto.pages.dev')
  })

  it('rate limits the 31st write from one device', async () => {
    const { h } = await setup()
    for (let i = 0; i < 30; i++) expect((await post(h)).status).toBe(403)
    const res = await post(h)
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'rate_limited' })
  })

  it('rejects a device id that is not a UUID', async () => {
    const { h } = await setup()
    const res = await call('/v1/boot', { headers: { ...h, 'X-Tack-Device': 'not-a-uuid' } })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'device_required' })
  })

  it('throttles failed auth per IP', async () => {
    const { h } = await setup()
    const bad = { ...h, 'X-Tack-Review': 'wrong' }
    for (let i = 0; i < 300; i++)
      expect((await call('/v1/boot', { headers: bad })).status).toBe(401)
    const res = await call('/v1/boot', { headers: bad })
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'rate_limited' })
  })

  it('does not let a rotating device id escape the IP limit', async () => {
    const { h } = await setup()
    const fresh = () => ({ ...h, 'X-Tack-Device': crypto.randomUUID() })
    for (let i = 0; i < 300; i++) expect((await post(fresh())).status).toBe(403)
    const res = await post(fresh())
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'rate_limited' })
  })

  it('keeps IP buckets separate', async () => {
    const { h } = await setup()
    for (let i = 0; i < 301; i++) await call('/v1/boot', { headers: h })
    expect((await call('/v1/boot', { headers: h })).status).toBe(429)
    const other = { ...h, 'CF-Connecting-IP': crypto.randomUUID() }
    expect((await call('/v1/boot', { headers: other })).status).toBe(200)
  })
})
