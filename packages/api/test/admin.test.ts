import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/client'
import { identities, invites, members, sessions, users } from '../src/db/schema'
import { ago } from '../src/routes/admin-view'
import { acceptInvite, createInvite, createTokenLink } from '../src/services/invites'
import { createToken } from '../src/services/tokens'
import { type Claims, fakeGoogle, goodClaims, settings, signToken } from './google-fake'
import {
  answerOf,
  call,
  headersFor,
  runTool,
  seedProject,
  signIn,
  type TestProject,
  validInput,
} from './helpers'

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

  it('refuses the owner email once someone else owns the space, and saves nothing', async () => {
    await signIn(await seedProject(), { email: 'first@example.com', owner: true })
    expect((await comeBack()).headers.get('Location')).toBe('/admin?notice=not-host')
    expect(await db(env).select().from(users)).toHaveLength(1)
    expect(await db(env).select().from(identities)).toHaveLength(1)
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

  it('goes back to the page when the request was used or ran out', async () => {
    const start = await call('/auth/google/admin', { redirect: 'manual', headers: ip() })
    const state = new URL(start.headers.get('Location') ?? '').searchParams.get('state') ?? ''
    const query = new URLSearchParams({ state, code: 'g1' })
    const res = await call(`/auth/google/callback?${query}`, { redirect: 'manual', headers: ip() })
    expect(res.headers.get('Location')).toBe('/admin?notice=failed')
    expect(google.tokenCalls).toHaveLength(0)
  })

  it('does not call a sign-in failed that already worked', async () => {
    const html = await (await open(await hostCookie(), '/admin?notice=failed')).text()
    expect(html).toContain('Sign out')
    expect(html).not.toContain('finish. Try again.')
  })

  it('says what to do when Google is not set up', async () => {
    Object.assign(env, { GOOGLE_CLIENT_ID: '' })
    expect(await (await open()).text()).toContain('bun run admin-link --remote')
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

  it('can be signed out of after it ended', async () => {
    const res = await press('tack_admin=ts_old', '/sign-out')
    expect(res.headers.get('Location')).toBe('/admin?notice=signed-out')
    expect(res.headers.get('Set-Cookie')).toContain('Max-Age=0')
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
    expect(html).toContain('>proto.pages.dev. No comments yet. ')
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

describe('people', () => {
  const page = async (cookie?: string) => (await open(cookie ?? (await hostCookie()))).text()
  const codeIn = (html: string) => /\/invite\/([0-9a-f]{48})/.exec(html)?.[1] ?? ''
  const openInvite = (code: string) => call(`/invite/${code}`, { headers: ip() })
  const noticeOf = (res: Response) => res.headers.get('Location')

  it('are one line until someone is invited', async () => {
    const html = await page()
    expect(html).toContain('Nobody else is on your Tack.')
    expect(html).toContain('Invite someone')
  })

  it('show counts, and nothing that opens their comments', async () => {
    const { token } = await invited()
    const shop = answerOf(
      await runTool(token, 'create_project', {
        name: 'Their shop',
        allowedOrigins: [PROTOTYPE],
        address: `${PROTOTYPE}/secret-shop/`,
      }),
    )
    const { headers } = await signIn(shop)
    const body = JSON.stringify(validInput({ body: 'a private remark' }))
    await call('/v1/threads', { method: 'POST', headers, body })
    await invited('Bo', 'bo@example.com')
    const html = await page()
    for (const text of [
      'Ana',
      'ana@example.com',
      'Their shop',
      '1 prototype, 1 open',
      '0 prototypes',
    ]) {
      expect(html).toContain(text)
    }
    for (const secret of [
      'a private remark',
      'secret-shop',
      PROTOTYPE,
      shop.reviewCode,
      shop.key,
    ]) {
      expect(html).not.toContain(secret)
    }
  })

  it('make an invite that works, and cancel one', async () => {
    const cookie = await hostCookie()
    const made = await press(cookie, '/invites', { name: 'Bo', email: 'bo@example.com' })
    const code = codeIn(await made.text())
    expect((await openInvite(code)).status).toBe(200)
    const [row] = await db(env).select().from(invites)
    expect(await page(cookie)).toContain('Cancel link')
    const res = await press(cookie, `/invites/${row.id}/cancel`)
    expect(noticeOf(res)).toBe('/admin?notice=invite-cancelled')
    expect((await openInvite(code)).status).toBe(404)
    expect(await page(cookie)).not.toContain('Cancel link')
  })

  it('say so when the link was accepted a moment before', async () => {
    const { invite, code } = await createInvite(env, { name: 'Bo', email: 'bo@example.com' })
    const cookie = await hostCookie()
    const token = (await acceptInvite(env, code))?.token ?? ''
    const res = await press(cookie, `/invites/${invite.id}/cancel`)
    expect(noticeOf(res)).toBe('/admin?notice=token-ended')
    expect((await whoami(token)).status).toBe(401)
  })

  it('pause a space and bring it back', async () => {
    const { inviteId, token } = await invited()
    const cookie = await hostCookie()
    const paused = await press(cookie, `/invites/${inviteId}/pause`)
    expect(noticeOf(paused)).toBe('/admin?notice=paused')
    expect((await whoami(token)).status).toBe(403)
    const html = await page(cookie)
    expect(html).toContain('>Paused<')
    expect(html).toContain('Resume space')
    const resumed = await press(cookie, `/invites/${inviteId}/resume`)
    expect(noticeOf(resumed)).toBe('/admin?notice=resumed')
    expect((await whoami(token)).status).toBe(200)
  })

  it('end a token and make a new one, more than once', async () => {
    const { inviteId, token } = await invited()
    const cookie = await hostCookie()
    const endToken = () => press(cookie, `/invites/${inviteId}/end-token`)
    expect(noticeOf(await endToken())).toBe('/admin?notice=token-ended')
    expect((await whoami(token)).status).toBe(401)
    const without = await page(cookie)
    expect(without).toContain('>No active token<')
    expect(without).not.toContain('/end-token"')

    const made = await press(cookie, `/invites/${inviteId}/token-link`)
    const fresh = (await acceptInvite(env, codeIn(await made.text())))?.token ?? ''
    expect((await whoami(fresh)).status).toBe(200)
    await endToken()
    expect((await whoami(fresh)).status).toBe(401)
  })

  it('show only the pause when a paused space has no token either', async () => {
    const { inviteId } = await invited()
    const cookie = await hostCookie()
    await press(cookie, `/invites/${inviteId}/end-token`)
    await press(cookie, `/invites/${inviteId}/pause`)
    const html = await page(cookie)
    expect(html).toContain('>Paused<')
    expect(html).not.toContain('>No active token<')
  })

  it('keep the token in use when a token link is cancelled', async () => {
    const { inviteId, token } = await invited()
    const { invite } = await createTokenLink(env, inviteId)
    await press(await hostCookie(), `/invites/${invite.id}/cancel`)
    expect((await whoami(token)).status).toBe(200)
  })

  it.each([
    ['a sister subdomain', { Origin: 'https://sister.tack.test' }],
    ['a site the browser hides', { Origin: 'null', 'Sec-Fetch-Site': 'same-site' }],
    ['nowhere', {}],
  ] as [string, Record<string, string>][])('refuse a press from %s', async (_, headers) => {
    const { inviteId, token } = await invited()
    const cookie = await hostCookie()
    const paths = ['pause', 'end-token', 'token-link', 'cancel'].map(
      (a) => `/invites/${inviteId}/${a}`,
    )
    for (const path of [...paths, '/invites', '/sign-out']) {
      expect((await press(cookie, path, {}, headers)).status).toBe(403)
    }
    expect((await whoami(token)).status).toBe(200)
    expect(await page(cookie)).toContain('Sign out')
  })

  it('take a press from our own page, the way browsers send it', async () => {
    const { inviteId } = await invited()
    const headers = { Origin: 'null', 'Sec-Fetch-Site': 'same-origin' }
    const res = await press(await hostCookie(), `/invites/${inviteId}/pause`, {}, headers)
    expect(res.status).toBe(303)
  })

  it('change nothing after the sign-in ran out, and say so', async () => {
    const { inviteId, token } = await invited()
    for (const path of [`/invites/${inviteId}/pause`, '/invites']) {
      const res = await press('tack_admin=ts_old', path, { name: 'X', email: 'x@example.com' })
      expect(noticeOf(res)).toBe('/admin?notice=signed-out-first')
    }
    expect((await whoami(token)).status).toBe(200)
    expect(await db(env).select().from(invites)).toHaveLength(1)
    const html = await (await open('', '/admin?notice=signed-out-first')).text()
    expect(html).toContain(
      'You were signed out, so nothing changed. Open the page again and retry.',
    )
  })

  it('are named on every button', async () => {
    const { inviteId } = await invited()
    await createInvite(env, { name: 'Bo', email: 'bo@example.com' })
    const cookie = await hostCookie()
    const html = await page(cookie)
    for (const name of [
      'New token link for Ana',
      'Pause space of Ana',
      'End token of Ana',
      'Cancel link for Bo',
    ]) {
      expect(html).toContain(`aria-label="${name}"`)
    }
    await press(cookie, `/invites/${inviteId}/pause`)
    expect(await page(cookie)).toContain('aria-label="Resume space of Ana"')
  })

  it('answer plainly when something is wrong', async () => {
    const cookie = await hostCookie()
    const bad = await press(cookie, '/invites', { name: '', email: 'nope' })
    expect(bad.status).toBe(400)
    expect((await press(cookie, `/invites/${crypto.randomUUID()}/pause`)).status).toBe(404)
    expect((await press(cookie, `/invites/${crypto.randomUUID()}/explode`)).status).toBe(404)
  })
})

it('writes times the way people say them', () => {
  const now = Date.UTC(2026, 11, 25)
  expect(ago(now - 1000, now)).toBe('just now')
  expect(ago(now - 5 * 60_000, now)).toBe('5 minutes ago')
  expect(ago(now - DAY, now)).toBe('yesterday')
  expect(ago(now - 40 * DAY, now)).toBe('15 November 2026')
})

it.each(['/admin/', '/admin/invites', '/admin/invites/some-id/pause', '/admin/sign-out'])(
  'goes to the page when %s is opened as an address',
  async (path) => {
    const res = await call(path, { redirect: 'manual', headers: ip() })
    expect(res.headers.get('Location')).toBe('/admin')
  },
)

it('leaves the token routes as they were', async () => {
  const { token } = await createToken(env, 'default', 'Afni')
  expect(await (await whoami(token)).json()).toEqual({ ownerName: 'Afni' })
  expect((await open('', '/admin/projects')).status).toBe(401)
})
