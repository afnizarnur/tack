import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/client'
import { identities, invites, members, sessions, users } from '../src/db/schema'
import { ago } from '../src/routes/admin-view'
import { acceptInvite, createInvite } from '../src/services/invites'
import { createToken } from '../src/services/tokens'
import { type Claims, fakeGoogle, goodClaims, settings, signToken } from './google-fake'
import { call, headersFor, seedProject, signIn, type TestProject, validInput } from './helpers'

const BASE = 'http://tack.test'
const PROTOTYPE = 'https://proto.pages.dev'
const OWNER = 'host@example.com'
const DAY = 24 * 60 * 60 * 1000

let google: ReturnType<typeof fakeGoogle>
let nonce = ''
let claims: Claims = {}

beforeEach(() => {
  Object.assign(env, settings, { OWNER_EMAIL: OWNER })
  claims = { sub: 'host', email: OWNER, name: 'Hosty' }
  google = fakeGoogle(() => signToken(goodClaims(nonce, claims)))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  Object.assign(env, { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', OWNER_EMAIL: '' })
})

const ip = () => ({ 'CF-Connecting-IP': crypto.randomUUID() })

async function comeBack(extra: Record<string, string> = { code: 'g1' }, base = BASE) {
  const start = await call('/auth/google/admin', { redirect: 'manual', headers: ip() }, base)
  expect(start.status).toBe(302)
  const url = new URL(start.headers.get('Location') ?? '')
  nonce = url.searchParams.get('nonce') ?? ''
  const query = new URLSearchParams({ state: url.searchParams.get('state') ?? '', ...extra })
  const Cookie = (start.headers.get('Set-Cookie') ?? '').split(';')[0]
  const headers = { Cookie, ...ip() }
  return call(`/auth/google/callback?${query}`, { redirect: 'manual', headers }, base)
}

async function hostCookie(): Promise<string> {
  const res = await comeBack()
  expect(res.headers.get('Location')).toBe('/admin')
  return (res.headers.get('Set-Cookie') ?? '').split(';')[0]
}

const open = (cookie = '', path = '/admin') =>
  call(path, { headers: { ...ip(), ...(cookie ? { Cookie: cookie } : {}) } })

const press = (
  cookie: string,
  path: string,
  body: Record<string, string> = {},
  headers: Record<string, string> = { Origin: BASE },
) =>
  call(`/admin${path}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { ...ip(), Cookie: cookie, ...headers },
    body: new URLSearchParams(body),
  })

async function invited(name = 'Ana', email = 'ana@example.com') {
  const { invite, code } = await createInvite(env, { name, email })
  const token = (await acceptInvite(env, code))?.token ?? ''
  const [row] = await db(env).select().from(invites).where(eq(invites.id, invite.id))
  return { inviteId: invite.id, token, space: row.workspaceId ?? '' }
}

const whoami = (token: string) =>
  call('/admin/whoami', { headers: { ...ip(), Authorization: `Bearer ${token}` } })

describe('signing in', () => {
  it('uses the redirect address every Tack already has', async () => {
    const res = await call('/auth/google/admin', { redirect: 'manual', headers: ip() })
    const url = new URL(res.headers.get('Location') ?? '')
    expect(url.searchParams.get('redirect_uri')).toBe(`${BASE}/auth/google/callback`)
  })

  it('lets the owner in, with a cookie scripts cannot read and only a hash saved', async () => {
    const res = await comeBack()
    const cookie = res.headers.get('Set-Cookie') ?? ''
    expect(cookie).toMatch(/^tack_admin=ts_[\w-]{43}; /)
    for (const part of ['HttpOnly', 'SameSite=Lax', 'Path=/']) expect(cookie).toContain(part)
    const key = cookie.split(';')[0].split('=')[1]
    expect(JSON.stringify(await db(env).select().from(sessions))).not.toContain(key)
    expect(await (await open(`tack_admin=${key}`)).text()).toContain('Sign out')
  })

  it('ties the cookie to the address on https', async () => {
    const res = await comeBack(undefined, 'https://tack.test')
    expect(res.headers.get('Set-Cookie')).toMatch(/^__Host-tack_admin=.*Secure/)
  })

  it('refuses anyone else and saves nothing about them', async () => {
    claims = { sub: 'stranger', email: 'stranger@example.com' }
    const res = await comeBack()
    expect(res.headers.get('Location')).toBe('/admin?notice=not-host')
    expect(res.headers.get('Set-Cookie')).toBeNull()
    for (const table of [users, identities, members, sessions]) {
      expect(await db(env).select().from(table)).toHaveLength(0)
    }
  })

  it('refuses the owner of an invited space', async () => {
    await invited()
    claims = { sub: 'ana', email: 'ana@example.com' }
    expect((await comeBack()).headers.get('Location')).toBe('/admin?notice=not-host')
  })

  it('refuses the owner email once someone else owns the space', async () => {
    await signIn(await seedProject(), { email: 'first@example.com', owner: true })
    expect((await comeBack()).headers.get('Location')).toBe('/admin?notice=not-host')
  })

  it('knows the owner by Google account after the email changes', async () => {
    await hostCookie()
    claims = { sub: 'host', email: 'new@example.com' }
    await hostCookie()
  })

  it('goes back with a reason when it is cancelled or fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const cancelled = await comeBack({ error: 'access_denied' })
    expect(cancelled.headers.get('Location')).toBe('/admin?notice=cancelled')
    claims = { email_verified: false }
    expect((await comeBack()).headers.get('Location')).toBe('/admin?notice=failed')
    expect(google.tokenCalls).toHaveLength(1)
  })

  it('says what to do when Google is not set up', async () => {
    Object.assign(env, { GOOGLE_CLIENT_ID: '' })
    expect(await (await open()).text()).toContain('bun run setup')
    const res = await call('/auth/google/admin', { redirect: 'manual', headers: ip() })
    expect(res.headers.get('Location')).toBe('/admin')
  })
})

describe('the sign-in', () => {
  it('ends after 7 days, on signing out, and when the owner is replaced', async () => {
    const signedIn = async (cookie: string) =>
      (await (await open(cookie)).text()).includes('Sign out')
    const first = await hostCookie()
    expect(await signedIn(first)).toBe(true)
    const out = await press(first, '/sign-out')
    expect(out.headers.get('Location')).toBe('/admin?notice=signed-out')
    expect(await signedIn(first)).toBe(false)

    const second = await hostCookie()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 7 * DAY + 1 })
    expect(await signedIn(second)).toBe(false)
    vi.useRealTimers()

    const third = await hostCookie()
    await db(env).delete(members)
    expect(await signedIn(third)).toBe(false)
  })

  it('does not work at another address of the same Tack', async () => {
    const headers = { ...ip(), Cookie: await hostCookie() }
    const page = await call('/admin', { headers }, 'http://other.test')
    expect(await page.text()).not.toContain('Sign out')
  })

  it('is not enough to own only an invited space', async () => {
    const cookie = await hostCookie()
    const { space } = await invited()
    await db(env).update(members).set({ workspaceId: space })
    expect(await (await open(cookie)).text()).not.toContain('Sign out')
  })

  it('does not work on a prototype, and a prototype sign-in does not work here', async () => {
    const project = await seedProject({ allowedOrigins: [PROTOTYPE, BASE] })
    const key = (await hostCookie()).split('=')[1]
    const boot = await call('/v1/boot', { headers: headersFor(project, { session: key }) })
    expect(await boot.json()).toMatchObject({ me: null })

    const { headers } = await signIn(project, { origin: BASE, owner: true })
    const page = await open(`tack_admin=${headers['X-Tack-Session-Key']}`)
    expect(await page.text()).not.toContain('Sign out')
  })

  it('is not a way into the token routes', async () => {
    const cookie = await hostCookie()
    for (const path of ['/admin/whoami', '/admin/projects']) {
      expect((await open(cookie, path)).status).toBe(401)
    }
  })
})

describe('your prototypes', () => {
  const comment = async (project: TestProject, body = 'a private remark') => {
    const { headers } = await signIn(project)
    const input = JSON.stringify(validInput({ body }))
    const res = await call('/v1/threads', { method: 'POST', headers, body: input })
    expect(res.status).toBe(201)
  }
  const page = async () => (await open(await hostCookie())).text()

  it('says how many comments are open', async () => {
    const a = await seedProject({ allowedOrigins: [PROTOTYPE] })
    expect(await page()).toContain('No open comments')
    await comment(a)
    expect(await page()).toContain('1 open comment on 1 of 1')
    const b = await seedProject({ allowedOrigins: [PROTOTYPE] })
    await seedProject()
    await comment(a)
    await comment(b)
    expect(await page()).toContain('3 open comments on 2 of 3')
  })

  it('opens and copies the review link', async () => {
    const project = await seedProject({ name: 'Shop', allowedOrigins: [PROTOTYPE] })
    await comment(project)
    const html = await page()
    const link = `${PROTOTYPE}/home?review=${project.reviewCode}`
    expect(html).toContain(
      `<a class="btn" href="${link}" target="_blank" rel="noopener noreferrer" aria-label="Open Shop">Open</a>`,
    )
    expect(html).toMatch(
      new RegExp(`<button[^>]* data-copy-text="${link.replace('?', '\\?')}"[^>]* hidden`),
    )
    expect(html).toContain('proto.pages.dev/home')
    expect(html).not.toContain('a private remark')
  })

  it('has no buttons without an address, and says what to do', async () => {
    await seedProject({ allowedOrigins: [PROTOTYPE] })
    const html = await page()
    expect(html).toContain('Ask your assistant to save its address')
    expect(html).toContain(PROTOTYPE)
    expect(html).not.toContain('>Open</a>')
    expect(html).not.toContain('data-copy-text=')
  })

  it('starts with how to add the first one', async () => {
    const html = await page()
    expect(html).toContain('Add your first prototype')
    expect(html).toContain(`Follow ${BASE}/docs/setup.md`)
    expect(html).not.toContain('open comment')
  })

  it('escapes names, and cannot be stored or framed', async () => {
    await seedProject({ name: '<img src=x>' })
    const res = await open(await hostCookie(), '/admin?notice=<b>hi</b>')
    const html = await res.text()
    expect(html).toContain('&lt;img src=x&gt;')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('hi</b>')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
  })
})

it('writes times the way people say them', () => {
  const now = Date.UTC(2026, 11, 25)
  expect(ago(now - 1000, now)).toBe('just now')
  expect(ago(now - 5 * 60_000, now)).toBe('5 minutes ago')
  expect(ago(now - DAY, now)).toBe('yesterday')
  expect(ago(now - 40 * DAY, now)).toBe('15 November 2026')
})

it('answers at /admin/ too', async () => {
  const res = await call('/admin/', { redirect: 'manual', headers: ip() })
  expect(res.headers.get('Location')).toBe('/admin')
})

it('leaves the token routes as they were', async () => {
  const { token } = await createToken(env, 'default', 'Afni')
  expect(await (await whoami(token)).json()).toEqual({ ownerName: 'Afni' })
  expect((await open('', '/admin/projects')).status).toBe(401)
})
