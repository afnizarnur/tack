import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminLink, buildAdminLinkSql } from '../scripts/admin-link-lib'
import { db } from '../src/db/client'
import { adminLinks, comments, identities, invites, members, users } from '../src/db/schema'
import { newId, sha256Hex } from '../src/lib/ids'
import { acceptInvite, createInvite } from '../src/services/invites'
import { createToken } from '../src/services/tokens'
import { fakeGoogle, goodClaims, settings, signToken } from './google-fake'
import {
  answerOf,
  call,
  headersFor,
  joinAsGuest,
  rpc,
  runTool,
  seedProject,
  validInput,
} from './helpers'

const BASE = 'http://tack.test'
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const LINK = /^http:\/\/tack\.test\/admin\/open\/([0-9a-f]{48})$/

let token = ''

beforeEach(async () => {
  token = (await createToken(env, 'default', 'Afnizar')).token
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  Object.assign(env, {
    GOOGLE_CLIENT_ID: '',
    GOOGLE_CLIENT_SECRET: '',
    OWNER_EMAIL: '',
    HOST_NAME: '',
    REVIEWERS: '',
  })
})

const ip = () => ({ 'CF-Connecting-IP': crypto.randomUUID() })

async function newLink(): Promise<string> {
  const { link } = answerOf(await runTool(token, 'create_admin_link'))
  return new URL(link).pathname
}

const get = (path: string, cookie = '') =>
  call(path, { redirect: 'manual', headers: { ...ip(), ...(cookie ? { Cookie: cookie } : {}) } })

const press = (path: string, cookie = '', headers: Record<string, string> = { Origin: BASE }) =>
  call(path, {
    method: 'POST',
    redirect: 'manual',
    headers: { ...ip(), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: new URLSearchParams(),
  })

const cookieOf = (res: Response) => (res.headers.get('Set-Cookie') ?? '').split(';')[0]

async function signedIn(): Promise<string> {
  const res = await press(await newLink())
  expect(res.status).toBe(303)
  return cookieOf(res)
}

const isOpen = async (cookie: string) =>
  (await (await get('/admin', cookie)).text()).includes('Sign out')

describe('the tool', () => {
  it('returns a link and stores only its hash', async () => {
    const before = Date.now()
    const { link, expiresAt } = answerOf(await runTool(token, 'create_admin_link'))
    const code = LINK.exec(link)?.[1] ?? ''
    expect(code).not.toBe('')
    expect(expiresAt).toBeGreaterThanOrEqual(before + 15 * MINUTE)
    expect(expiresAt).toBeLessThan(before + 16 * MINUTE)
    const rows = await db(env).select().from(adminLinks)
    expect(rows).toMatchObject([{ codeHash: await sha256Hex(code), usedAt: null }])
    expect(JSON.stringify(rows)).not.toContain(code)
  })

  it('is not there for an invited space', async () => {
    const { code } = await createInvite(env, { name: 'Ben', email: 'ben@example.com' })
    const space = await acceptInvite(env, code)
    const { result } = await rpc(space?.token ?? '', 'tools/list')
    const names = result.tools.map((tool: { name: string }) => tool.name)
    expect(names).toContain('list_threads')
    expect(names).not.toContain('create_admin_link')
  })

  it('clears links that ran out', async () => {
    await newLink()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 16 * MINUTE })
    await newLink()
    expect(await db(env).select().from(adminLinks)).toHaveLength(1)
  })
})

describe('the link', () => {
  it('is not used up by opening it', async () => {
    const path = await newLink()
    for (let i = 0; i < 3; i++) {
      const res = await get(path)
      expect(res.status).toBe(200)
      expect(res.headers.get('Set-Cookie')).toBeNull()
      expect(res.headers.get('Cache-Control')).toBe('no-store')
      expect(res.headers.get('Referrer-Policy')).toBe('no-referrer')
      expect(await res.text()).toContain('Open your admin page</button>')
    }
    expect((await press(path)).status).toBe(303)
  })

  it('signs in once', async () => {
    Object.assign(env, { HOST_NAME: 'Ana Díaz' })
    const path = await newLink()
    const res = await press(path)
    expect(res.headers.get('Location')).toBe('/admin')
    expect(res.headers.get('Set-Cookie')).toContain('HttpOnly')
    const html = await (await get('/admin', cookieOf(res))).text()
    expect(html).toContain('Ana Díaz')
    expect(html).toContain('Your prototypes')

    const again = await press(path)
    expect(again.status).toBe(404)
    expect(again.headers.get('Set-Cookie')).toBeNull()
    expect(await again.text()).toContain('This link doesn&#39;t work')
  })

  it('takes a second press by the same person to the page', async () => {
    const path = await newLink()
    const cookie = cookieOf(await press(path))
    for (const res of [await press(path, cookie), await get(path, cookie)]) {
      expect(res.status).toBe(303)
      expect(res.headers.get('Location')).toBe('/admin')
    }
  })

  it('is used up by someone who is signed in already', async () => {
    const cookie = await signedIn()
    const path = await newLink()
    expect((await get(path, cookie)).status).toBe(200)
    const res = await press(path, cookie)
    expect(res.headers.get('Location')).toBe('/admin')
    expect((await press(path)).status).toBe(404)
  })

  it('stays out of the logs when something breaks', async () => {
    const path = await newLink()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = vi.spyOn(env.DB, 'prepare').mockImplementation(() => {
      throw new Error('D1 is down')
    })
    const res = await get(path)
    broken.mockRestore()
    expect(res.status).toBe(500)
    expect(log).not.toHaveBeenCalled()
  })

  it('has a name to show when the host has none', async () => {
    expect(await (await get('/admin', await signedIn())).text()).toContain('Your Tack')
  })

  it('gives one of two people who press at once a sign-in', async () => {
    const path = await newLink()
    const both = await Promise.all([press(path), press(path)])
    expect(both.map((res) => res.status).sort()).toEqual([303, 404])
  })

  it('cannot be pressed from another site', async () => {
    const path = await newLink()
    expect((await press(path, '', { Origin: 'https://evil.com' })).status).toBe(403)
    expect((await press(path)).status).toBe(303)
  })

  it('ends after 15 minutes', async () => {
    const path = await newLink()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 15 * MINUTE + 1 })
    expect((await get(path)).status).toBe(404)
    expect((await press(path)).status).toBe(404)
  })

  it.each(['0'.repeat(48), 'nope', 'G'.repeat(48)])('refuses the code %s', async (code) => {
    expect((await get(`/admin/open/${code}`)).status).toBe(404)
    expect((await press(`/admin/open/${code}`)).status).toBe(404)
  })
})

describe('the sign-in it gives', () => {
  it('can invite, and ends by signing out', async () => {
    const cookie = await signedIn()
    const res = await call('/admin/invites', {
      method: 'POST',
      headers: { ...ip(), Cookie: cookie, Origin: BASE },
      body: new URLSearchParams({ name: 'Ben', email: 'ben@example.com' }),
    })
    expect(res.status).toBe(200)
    expect(await db(env).select().from(invites)).toHaveLength(1)
    await press('/admin/sign-out', cookie)
    expect(await isOpen(cookie)).toBe(false)
  })

  it('ends after 7 days', async () => {
    const cookie = await signedIn()
    expect(await isOpen(cookie)).toBe(true)
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 7 * DAY + 1 })
    expect(await isOpen(cookie)).toBe(false)
  })

  it('works nowhere else', async () => {
    const cookie = await signedIn()
    const key = cookie.split('=')[1]
    const p = await seedProject()
    const boot = await call('/v1/boot', { headers: headersFor(p, { session: key, origin: BASE }) })
    expect(await boot.json()).toMatchObject({ me: null })
    expect((await get('/admin/projects', cookie)).status).toBe(401)
  })

  it('makes nobody the owner, so the owner email still works later', async () => {
    await signedIn()
    for (const table of [members, users, identities]) {
      expect(await db(env).select().from(table)).toEqual([])
    }
    Object.assign(env, settings, { OWNER_EMAIL: 'host@example.com' })
    let nonce = ''
    fakeGoogle(() => signToken(goodClaims(nonce, { sub: 'host', email: 'host@example.com' })))
    const start = await get('/auth/google/admin')
    const url = new URL(start.headers.get('Location') ?? '')
    nonce = url.searchParams.get('nonce') ?? ''
    const state = url.searchParams.get('state') ?? ''
    const query = new URLSearchParams({ state, code: 'g1' })
    const back = await get(`/auth/google/callback?${query}`, cookieOf(start))
    expect(back.headers.get('Location')).toBe('/admin')
    expect(await db(env).select().from(members)).toMatchObject([{ role: 'owner' }])
  })
})

describe('the closed admin page', () => {
  it('says how to get a link without Google', async () => {
    const html = await (await get('/admin')).text()
    expect(html).toContain('Ask your assistant for an admin link')
    expect(html).toContain('bun run admin-link --remote')
    expect(html).not.toContain('Sign in with Google')
  })

  it.each(['', 'guests'])('offers both with Google set up, REVIEWERS %j', async (REVIEWERS) => {
    Object.assign(env, settings, { REVIEWERS })
    const html = await (await get('/admin')).text()
    expect(html).toContain('Sign in with Google')
    expect(html).toContain('ask your assistant for an admin link')
    expect(await isOpen(await signedIn())).toBe(true)
  })
})

describe('a comment that asks for a link', () => {
  async function thread() {
    Object.assign(env, { REVIEWERS: 'guests' })
    const p = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
    const { headers } = await joinAsGuest(p)
    const init = { method: 'POST', headers, body: JSON.stringify(validInput()) }
    const { id } = await (await call('/v1/threads', init)).json<{ id: string }>()
    return { projectId: p.id, threadId: id }
  }

  it('never gets one in a reply', async () => {
    const where = await thread()
    for (const code of [(await newLink()).split('/').pop(), 'AB'.repeat(24)]) {
      const answer = await runTool(token, 'reply', { ...where, body: `Here: ${code}.` })
      expect(answer.isError).toBe(true)
      expect(answerOf(answer)).toEqual({ error: 'invalid_input' })
    }
    expect(await db(env).select().from(comments)).toHaveLength(1)
  })

  it('never gets one in a note, and the thread stays open', async () => {
    const where = await thread()
    const code = (await newLink()).split('/').pop()
    for (const extra of [{ note: `Here: ${code}` }, { deployVersion: code }]) {
      const answer = await runTool(token, 'resolve', { ...where, ...extra })
      expect(answerOf(answer)).toEqual({ error: 'invalid_input' })
    }
    expect(await db(env).select().from(comments)).toHaveLength(1)
    const { status } = answerOf(await runTool(token, 'get_thread', where))
    expect(status).toBe('open')
  })

  it('never gets one in the name of a project', async () => {
    const { projectId } = await thread()
    const name = (await newLink()).split('/').pop()
    for (const [tool, args] of [
      ['create_project', { name }],
      ['update_project', { projectId, name }],
    ] as const) {
      expect(answerOf(await runTool(token, tool, args))).toEqual({ error: 'invalid_input' })
    }
  })

  it('still gets a commit id', async () => {
    const answer = await runTool(token, 'reply', {
      ...(await thread()),
      body: `Fixed in ${'a1'.repeat(20)}`,
    })
    expect(answer.isError).toBeFalsy()
  })
})

describe('the script', () => {
  const code = 'ab'.repeat(24)

  it('makes a row that opens the page', async () => {
    const row = { id: newId(), hash: await sha256Hex(code), createdAt: Date.now() }
    await env.DB.prepare(buildAdminLinkSql(row)).run()
    expect((await press(`/admin/open/${code}`)).status).toBe(303)
  })

  it('refuses values that are not what they should be', async () => {
    const row = { id: newId(), hash: await sha256Hex(code), createdAt: 1 }
    expect(() => buildAdminLinkSql({ ...row, id: "x'" })).toThrow()
    expect(() => buildAdminLinkSql({ ...row, hash: "x'" })).toThrow()
    expect(() => buildAdminLinkSql({ ...row, createdAt: Number.NaN })).toThrow()
  })

  it('writes the link', () => {
    expect(adminLink('https://tack.example.com', code)).toBe(
      `https://tack.example.com/admin/open/${code}`,
    )
    expect(adminLink(null, code)).toBe(`/admin/open/${code}`)
  })
})

describe('inviting someone', () => {
  async function pages() {
    const list = await (await get('/admin', await signedIn())).text()
    const { result } = await rpc(token, 'tools/list')
    const tool = result.tools.find((t: { name: string }) => t.name === 'create_invite')
    const { code } = await createInvite(env, { name: 'Ben', email: 'ben@example.com' })
    const accepted = await (await press(`/invite/${code}`)).text()
    return { list, accepted, tool: tool.description as string }
  }

  it('does not mention Google on a Tack where people type a name', async () => {
    Object.assign(env, { REVIEWERS: 'guests' })
    const { list, accepted, tool } = await pages()
    expect(list).toContain('<label>Email<input')
    expect(accepted).toContain('Your space is ready')
    expect(accepted).toContain('4. Try it')
    expect(tool).toContain('their name and email')
    for (const text of [list, accepted, tool]) expect(text).not.toContain('Google')
  })

  it('asks for the Google email otherwise', async () => {
    const { list, accepted, tool } = await pages()
    expect(list).toContain('<label>Google email<input')
    expect(accepted).toContain('4. Become the owner')
    expect(tool).toContain('their name and Google email')
  })
})
