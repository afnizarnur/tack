import { env } from 'cloudflare:workers'
import type { Me, ThreadDetail } from '@tack/shared'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/client'
import { identities, members, sessions, users } from '../src/db/schema'
import type { Env } from '../src/env'
import { reviewerMode } from '../src/lib/reviewers'
import { settings } from './google-fake'
import {
  call,
  headersFor,
  joinAsGuest,
  seedProject,
  signIn,
  type TestProject,
  validInput,
} from './helpers'

const ORIGIN = 'https://proto.pages.dev'
const DAY = 24 * 60 * 60 * 1000

type Boot = { me: Me | null; signIn: string }

let p: TestProject

const mode = (value: string) => Object.assign(env, { REVIEWERS: value })

beforeEach(async () => {
  mode('guests')
  p = await seedProject({ allowedOrigins: [ORIGIN] })
})

afterEach(() => {
  vi.useRealTimers()
  mode('')
  Object.assign(env, { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' })
})

const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
  call(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })

const join = (body: unknown, headers = headersFor(p)) => send('POST', '/v1/guest', headers, body)
const boot = async (headers: Record<string, string>) =>
  (await call('/v1/boot', { headers })).json<Boot>()
const write = (headers: Record<string, string>) =>
  send('POST', '/v1/threads', headers, validInput())

it.each([
  ['guests', 'guests'],
  ['google', 'google'],
  ['', 'google'],
  ['Guests', 'google'],
  ['guest', 'google'],
  [undefined, 'google'],
])('reads REVIEWERS %j as %s', (value, expected) => {
  expect(reviewerMode({ REVIEWERS: value } as Env)).toBe(expected)
})

describe('joining', () => {
  it('makes a guest from a name', async () => {
    const res = await join({ name: ' Maya ' })
    expect(res.status).toBe(200)
    const { sessionKey, me } = await res.json<{ sessionKey: string; me: Me }>()
    expect(me).toEqual({
      id: expect.any(String),
      name: 'Maya',
      picture: null,
      isOwner: false,
      isBlocked: false,
      guest: true,
    })
    expect(sessionKey).toMatch(/^ts_/)
    expect(JSON.stringify(await db(env).select().from(sessions))).not.toContain(sessionKey)
    expect(await db(env).select().from(users)).toMatchObject([
      { name: 'Maya', email: '', guest: true },
    ])
    expect(await db(env).select().from(identities)).toEqual([])
    expect(await db(env).select().from(members)).toEqual([])
  })

  it.each([
    [{ name: '' }],
    [{ name: '   ' }],
    [{ name: 'x'.repeat(61) }],
    [{ name: 'a\nb' }],
    [{ name: '\u200b' }],
    [{}],
  ])('refuses %j', async (body) => {
    const res = await join(body)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_input' })
    expect(await db(env).select().from(users)).toEqual([])
  })

  it.each(['x'.repeat(60), '🌱'])('accepts %s', async (name) => {
    expect((await join({ name })).status).toBe(200)
  })

  it('is closed on a Tack that uses Google', async () => {
    mode('google')
    const res = await join({ name: 'Maya' })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'sign_in_required' })
    expect(await db(env).select().from(users)).toEqual([])
  })

  it('is closed there for people who signed in with Google too', async () => {
    const { headers } = await signIn(p)
    mode('google')
    const res = await join({ name: 'Maya' }, headers)
    expect(res.status).toBe(403)
    expect(await db(env).select().from(users)).toHaveLength(1)
  })

  it('counts by address however the path is written', async () => {
    const maya = await joinAsGuest(p)
    const headers = { ...maya.headers, 'CF-Connecting-IP': crypto.randomUUID() }
    const odd = () => send('POST', '/v1/%67uest', headers, { name: 'Maya' })
    for (let i = 0; i < 30; i++) expect((await odd()).status).toBe(200)
    expect((await odd()).status).toBe(429)
    expect((await write(maya.headers)).status).toBe(201)
  })

  it('needs the review code and an allowed address', async () => {
    const wrong = await join({ name: 'Maya' }, { ...headersFor(p), 'X-Tack-Review': 'nope' })
    expect(wrong.status).toBe(401)
    const elsewhere = await join({ name: 'Maya' }, headersFor(p, { origin: 'https://evil.com' }))
    expect(elsewhere.status).toBe(403)
    expect(await elsewhere.json()).toEqual({ error: 'origin_not_allowed' })
  })

  it('stops one address from making guests without end', async () => {
    const ip = crypto.randomUUID()
    for (let i = 0; i < 30; i++) {
      expect((await join({ name: 'Maya' }, headersFor(p, { ip }))).status).toBe(200)
    }
    expect((await join({ name: 'Maya' }, headersFor(p, { ip }))).status).toBe(429)
    expect((await join({ name: 'Maya' })).status).toBe(200)
  })

  it('clears sessions that ran out', async () => {
    await joinAsGuest(p)
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 366 * DAY })
    await joinAsGuest(p)
    expect(await db(env).select().from(sessions)).toHaveLength(1)
  })
})

describe('changing the name', () => {
  const rename = (headers: Record<string, string>, name: string) =>
    send('PATCH', '/v1/guest', headers, { name })

  it('changes it on earlier comments too', async () => {
    const maya = await joinAsGuest(p)
    const thread = await (await write(maya.headers)).json<ThreadDetail>()
    const res = await rename(maya.headers, 'Maya L')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: maya.authorId, name: 'Maya L', guest: true })
    const again = await call(`/v1/threads/${thread.id}`, { headers: maya.headers })
    expect((await again.json<ThreadDetail>()).comments[0].author.name).toBe('Maya L')
    expect((await boot(maya.headers)).me?.name).toBe('Maya L')
  })

  it('leaves other guests alone', async () => {
    const maya = await joinAsGuest(p)
    const ben = await joinAsGuest(p, { name: 'Ben' })
    await rename(maya.headers, 'Maya L')
    expect((await boot(ben.headers)).me?.name).toBe('Ben')
  })

  it('refuses an empty name, Google accounts and people without a name', async () => {
    const maya = await joinAsGuest(p)
    expect((await rename(maya.headers, ' ')).status).toBe(400)
    const google = await rename((await signIn(p)).headers, 'New')
    expect(google.status).toBe(403)
    expect(await google.json()).toEqual({ error: 'not_yours' })
    const nobody = await rename(headersFor(p), 'New')
    expect(nobody.status).toBe(403)
    expect(await nobody.json()).toEqual({ error: 'sign_in_required' })
  })
})

describe('being a guest', () => {
  it('shows in boot', async () => {
    expect(await boot(headersFor(p))).toMatchObject({ signIn: 'guest', me: null })
    const maya = await joinAsGuest(p)
    expect(await boot(maya.headers)).toMatchObject({
      signIn: 'guest',
      me: { id: maya.authorId, name: 'Maya', guest: true, isOwner: false },
    })
  })

  it('lasts a year without use, and starts over with each use', async () => {
    const maya = await joinAsGuest(p)
    const start = Date.now()
    vi.useFakeTimers({ toFake: ['Date'], now: start })
    for (const [days, known] of [
      [364, true],
      [728, true],
      [728 + 366, false],
    ] as const) {
      vi.setSystemTime(start + days * DAY)
      expect(Boolean((await boot(maya.headers)).me), `day ${days}`).toBe(known)
    }
  })

  it('has no email to look up', async () => {
    const maya = await joinAsGuest(p)
    const owner = await signIn(p, { owner: true })
    const res = await call(`/v1/people/${maya.authorId}`, { headers: owner.headers })
    expect(await res.json()).toEqual({ id: maya.authorId, name: 'Maya', email: null })
  })
})

it('offers no Google sign-in on a prototype, whatever is saved', async () => {
  Object.assign(env, settings)
  const query = new URLSearchParams({ key: p.key, origin: ORIGIN, challenge: 'x'.repeat(43) })
  const start = () =>
    call(`/auth/google/start?${query}`, {
      redirect: 'manual',
      headers: { 'CF-Connecting-IP': crypto.randomUUID() },
    })
  const res = await start()
  expect(res.status).toBe(403)
  expect(await res.text()).toContain('On this Tack, people comment with just a name.')
  mode('google')
  expect((await start()).status).toBe(302)
})

describe('after a switch', () => {
  it('to Google, a guest only reads, and the comment says it came from a guest', async () => {
    const maya = await joinAsGuest(p)
    const thread = await (await write(maya.headers)).json<ThreadDetail>()
    mode('google')
    expect(await boot(maya.headers)).toMatchObject({ signIn: 'unavailable', me: null })
    const res = await write(maya.headers)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'sign_in_required' })
    const read = await call(`/v1/threads/${thread.id}`, { headers: maya.headers })
    const [comment] = (await read.json<ThreadDetail>()).comments
    expect(comment).toMatchObject({
      mine: false,
      author: { name: 'Maya', guest: true, signedIn: false },
    })
  })

  it('to guests, a Google sign-in still works', async () => {
    const rodrigo = await signIn(p)
    expect((await write(rodrigo.headers)).status).toBe(201)
    expect((await boot(rodrigo.headers)).me).toMatchObject({ name: 'Rodrigo', guest: false })
    const [row] = await db(env).select().from(users).where(eq(users.id, rodrigo.userId))
    expect(row.guest).toBe(false)
  })
})
