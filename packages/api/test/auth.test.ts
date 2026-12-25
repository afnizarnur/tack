import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/client'
import { authRequests, sessions } from '../src/db/schema'
import { base64UrlSha256 } from '../src/lib/ids'
import { fakeGoogle, goodClaims, settings, signToken } from './google-fake'
import { call, headersFor, seedProject, signIn, type TestProject } from './helpers'

const ORIGIN = 'https://proto.pages.dev'
const SECRET = 'widget-secret'
const DAY = 24 * 60 * 60 * 1000

let google: ReturnType<typeof fakeGoogle>
let nonce = ''

beforeEach(() => {
  Object.assign(env, settings)
  google = fakeGoogle(() => signToken(goodClaims(nonce)))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  Object.assign(env, { GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined })
})

const project = () => seedProject({ allowedOrigins: [ORIGIN] })

async function startPath(p: TestProject, overrides: Record<string, string> = {}) {
  const query = new URLSearchParams({
    key: p.key,
    origin: ORIGIN,
    challenge: await base64UrlSha256(SECRET),
    ...overrides,
  })
  return `/auth/google/start?${query}`
}

async function start(p: TestProject) {
  const res = await call(await startPath(p), { redirect: 'manual' })
  expect(res.status).toBe(302)
  const url = new URL(res.headers.get('Location') ?? '')
  const setCookie = res.headers.get('Set-Cookie') ?? ''
  return {
    res,
    url,
    setCookie,
    cookie: setCookie.split(';')[0],
    state: url.searchParams.get('state') ?? '',
    nonce: url.searchParams.get('nonce') ?? '',
  }
}

function callback(state: string, cookie: string, extra: Record<string, string> = { code: 'g1' }) {
  const query = new URLSearchParams({ state, ...extra })
  return call(`/auth/google/callback?${query}`, { headers: cookie ? { Cookie: cookie } : {} })
}

async function result(res: Response) {
  const html = await res.text()
  const json = /<script type="application\/json" id="tack-result">(.*?)<\/script>/s.exec(html)?.[1]
  return { html, data: json ? JSON.parse(json) : null }
}

async function getCode(p: TestProject): Promise<string> {
  const s = await start(p)
  nonce = s.nonce
  const { data } = await result(await callback(s.state, s.cookie))
  expect(data).toEqual({
    origin: ORIGIN,
    message: { type: 'tack:signed-in', code: expect.any(String) },
  })
  return data.message.code
}

const exchange = (p: TestProject, code: string, opts: { secret?: string; origin?: string } = {}) =>
  call('/v1/session', {
    method: 'POST',
    headers: headersFor(p, { origin: opts.origin }),
    body: JSON.stringify({ code, secret: opts.secret ?? SECRET }),
  })

const boot = async (headers: Record<string, string>) => {
  const res = await call('/v1/boot', { headers })
  expect(res.status).toBe(200)
  return (await res.json()) as { me: unknown; signIn: string }
}

describe('start', () => {
  it('sends the person to Google', async () => {
    const p = await project()
    const { url, setCookie, res } = await start(p)
    expect(url.origin).toBe('https://accounts.google.com')
    expect(url.searchParams.get('scope')).toBe('openid email profile')
    expect(url.searchParams.get('prompt')).toBe('select_account')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('redirect_uri')).toBe('http://tack.test/auth/google/callback')
    expect(url.toString()).not.toContain(p.reviewCode)
    expect(setCookie).toMatch(/^tack_auth_[0-9a-f-]{36}=[\w-]{43}; /)
    expect(setCookie).toContain('Path=/auth')
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Lax')
    expect(setCookie).toContain('Max-Age=600')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('Referrer-Policy')).toBe('no-referrer')
  })

  it('marks the cookie Secure on https', async () => {
    const path = await startPath(await project())
    const res = await call(path, { redirect: 'manual' }, 'https://tack.test')
    expect(res.headers.get('Set-Cookie')).toContain('Secure')
  })

  it('stores no readable secret', async () => {
    const { state, cookie } = await start(await project())
    const saved = JSON.stringify(await db(env).select().from(authRequests))
    expect(saved).not.toContain(state)
    expect(saved).not.toContain(state.split('.')[1])
    expect(saved).not.toContain(cookie.split('=')[1])
  })

  it('refuses an unknown project, a foreign origin and a bad challenge', async () => {
    const p = await project()
    const status = async (overrides: Record<string, string>) =>
      (await call(await startPath(p, overrides), { redirect: 'manual' })).status
    expect(await status({ key: 'pk_nope' })).toBe(404)
    expect(await status({ origin: 'https://evil.test' })).toBe(403)
    expect(await status({ origin: `${ORIGIN}/path` })).toBe(403)
    expect(await status({ origin: 'null' })).toBe(403)
    expect(await status({ challenge: 'short' })).toBe(400)
  })

  it('names a missing setting', async () => {
    Object.assign(env, { GOOGLE_CLIENT_SECRET: '' })
    const p = await project()
    const res = await call(await startPath(p), { redirect: 'manual' })
    expect(res.status).toBe(503)
    expect(await res.text()).toContain('GOOGLE_CLIENT_SECRET')
    expect((await boot(headersFor(p))).signIn).toBe('unavailable')
  })
})

describe('callback', () => {
  it('locks down the page', async () => {
    const s = await start(await project())
    nonce = s.nonce
    const res = await callback(s.state, s.cookie)
    const csp = res.headers.get('Content-Security-Policy') ?? ''
    const scriptNonce = /script-src 'nonce-([\w-]+)'/.exec(csp)?.[1]
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("base-uri 'none'")
    expect(scriptNonce).toBeTruthy()
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(res.headers.get('Cross-Origin-Opener-Policy')).toBeNull()
    expect(await res.text()).toContain(`<script nonce="${scriptNonce}">`)
  })

  it('tells nobody when the cookie or state is wrong', async () => {
    const p = await project()
    const a = await start(p)
    const b = await start(p)
    nonce = a.nonce
    const swapped = `${a.cookie.split('=')[0]}=${b.cookie.split('=')[1]}`
    for (const [state, cookie] of [
      [a.state, ''],
      [a.state, b.cookie],
      [a.state, swapped],
      [`${a.state}x`, a.cookie],
      ['nonsense', a.cookie],
    ]) {
      const res = await callback(state, cookie)
      expect(res.status).toBe(400)
      expect((await result(res)).data).toBeNull()
    }
    expect(google.tokenCalls).toHaveLength(0)
  })

  it('works once', async () => {
    const s = await start(await project())
    nonce = s.nonce
    expect((await callback(s.state, s.cookie)).status).toBe(200)
    const again = await callback(s.state, s.cookie)
    expect(again.status).toBe(400)
    expect((await result(again)).data).toBeNull()
  })

  it('expires after 10 minutes', async () => {
    const s = await start(await project())
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 + 1 })
    expect((await callback(s.state, s.cookie)).status).toBe(400)
  })

  it('reports a cancelled sign-in', async () => {
    const s = await start(await project())
    const res = await callback(s.state, s.cookie, { error: 'access_denied' })
    expect((await result(res)).data).toEqual({
      origin: ORIGIN,
      message: { type: 'tack:sign-in-failed', reason: 'cancelled' },
    })
  })

  it('reports a failed sign-in without details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = await start(await project())
    nonce = 'wrong'
    const { data } = await result(await callback(s.state, s.cookie))
    expect(data.message).toEqual({ type: 'tack:sign-in-failed', reason: 'failed' })
  })

  it('lets two sign-ins run at once', async () => {
    const p = await project()
    const other = await project()
    const a = await start(p)
    const b = await start(other)
    const cookies = `${a.cookie}; ${b.cookie}`
    nonce = b.nonce
    const second = await result(await callback(b.state, cookies))
    nonce = a.nonce
    const first = await result(await callback(a.state, cookies))
    expect((await exchange(p, first.data.message.code)).status).toBe(200)
    expect((await exchange(other, second.data.message.code)).status).toBe(200)
  })
})

describe('session', () => {
  it('returns a key and who you are, and stores only a hash', async () => {
    const p = await project()
    const res = await exchange(p, await getCode(p))
    expect(res.status).toBe(200)
    const body = (await res.json()) as { sessionKey: string; me: unknown }
    expect(body.sessionKey).toMatch(/^ts_[\w-]{43}$/)
    expect(body.me).toEqual({
      id: expect.any(String),
      name: 'Nico',
      picture: 'https://lh3.googleusercontent.com/a/x',
      isOwner: false,
      isBlocked: false,
      guest: false,
    })
    expect(JSON.stringify(body)).not.toContain('nico@example.com')
    const [saved] = await db(env).select().from(sessions)
    expect(JSON.stringify(saved)).not.toContain(body.sessionKey)
    const booted = await boot(headersFor(p, { session: body.sessionKey }))
    expect(booted).toMatchObject({ me: body.me, signIn: 'ready' })
    expect(JSON.stringify(booted)).not.toContain('nico@example.com')
  })

  it('accepts a code once', async () => {
    const p = await project()
    const code = await getCode(p)
    expect((await exchange(p, code)).status).toBe(200)
    const again = await exchange(p, code)
    expect(again.status).toBe(400)
    expect(await again.json()).toEqual({ error: 'invalid_input' })
  })

  it('refuses a code with another secret, project or origin', async () => {
    const p = await seedProject({ allowedOrigins: [ORIGIN, 'https://other.pages.dev'] })
    const other = await project()
    const code = await getCode(p)
    expect((await exchange(p, code, { secret: 'guess' })).status).toBe(400)
    expect((await exchange(other, code)).status).toBe(400)
    expect((await exchange(p, code, { origin: 'https://other.pages.dev' })).status).toBe(400)
    expect((await exchange(p, code)).status).toBe(200)
  })

  it('refuses a code after 60 seconds', async () => {
    const p = await project()
    const code = await getCode(p)
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 61_000 })
    expect((await exchange(p, code)).status).toBe(400)
  })

  it('keeps request headers, which hold the keys, out of the logs', async () => {
    const config = await import('../wrangler.jsonc?raw')
    expect(config.default).toMatch(/"invocation_logs":\s*false/)
  })

  it('allows the session header across origins', async () => {
    const res = await call('/v1/boot', {
      method: 'OPTIONS',
      headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'GET' },
    })
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('X-Tack-Session-Key')
  })
})

describe('viewer', () => {
  it('is nobody with a bad key, another origin or another project', async () => {
    const p = await project()
    const other = await project()
    const { headers } = await signIn(p)
    expect((await boot(headers)).me).toMatchObject({ name: 'Rodrigo' })
    expect((await boot({ ...headers, 'X-Tack-Session-Key': 'ts_nope' })).me).toBeNull()
    expect((await boot({ ...headers, Origin: 'https://other.pages.dev' })).me).toBeNull()
    const { Origin: _origin, ...noOrigin } = headers
    expect((await boot(noOrigin)).me).toBeNull()
    const elsewhere = { 'X-Tack-Key': other.key, 'X-Tack-Review': other.reviewCode }
    expect((await boot({ ...headers, ...elsewhere })).me).toBeNull()
  })

  it('is nobody after signing out, only in that project', async () => {
    const p = await project()
    const other = await project()
    const a = await signIn(p, { email: 'nico@example.com' })
    const b = await signIn(other, { email: 'nico@example.com' })
    const res = await call('/v1/session', { method: 'DELETE', headers: a.headers })
    expect(res.status).toBe(204)
    expect((await boot(a.headers)).me).toBeNull()
    expect((await boot(b.headers)).me).not.toBeNull()
  })

  it('knows the owner', async () => {
    const { headers } = await signIn(await project(), { owner: true })
    expect((await boot(headers)).me).toMatchObject({ isOwner: true })
  })

  it('lasts 30 days from the last use', async () => {
    const { headers } = await signIn(await project())
    const now = Date.now()
    vi.useFakeTimers({ toFake: ['Date'], now: now + 29 * DAY })
    expect((await boot(headers)).me).not.toBeNull()
    vi.setSystemTime(now + 58 * DAY)
    expect((await boot(headers)).me).not.toBeNull()
    vi.setSystemTime(now + 88 * DAY + 1)
    expect((await boot(headers)).me).toBeNull()
  })

  it('saves the last use at most once a day', async () => {
    const { headers } = await signIn(await project())
    const lastUsed = async () => (await db(env).select().from(sessions))[0].lastUsedAt
    const created = await lastUsed()
    vi.useFakeTimers({ toFake: ['Date'], now: created + DAY - 1000 })
    await boot(headers)
    expect(await lastUsed()).toBe(created)
    vi.setSystemTime(created + DAY + 1000)
    await boot(headers)
    expect(await lastUsed()).toBe(created + DAY + 1000)
  })
})
