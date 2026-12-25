import { env } from 'cloudflare:workers'
import type { ThreadDetail } from '@tack/shared'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { authors, blocks, members } from '../src/db/schema'
import { publicRoutes } from '../src/routes/public'
import { addComment } from '../src/services/comments'
import { getProjectById } from '../src/services/projects'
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

type Headers = Record<string, string>
type Caller = 'signedOut' | 'writer' | 'other' | 'owner' | 'blocked'

const move = {
  anchor: { selector: 'p', text: '', offsetX: 1, offsetY: 1, spot: { x: 0, y: 0 } },
  element: { text: '', values: {}, markup: '' },
  pageUrl: `${ORIGIN}/`,
  viewport: { width: 100, height: 100 },
}
const refresh = {
  spot: { x: 0.1, y: 1 },
  was: { selector: 'main > h1', offsetX: 10, offsetY: 20 },
}

type Write = {
  route: string
  method: string
  path: (t: ThreadDetail) => string
  body?: unknown
  ok: number
  only?: Caller[]
  before?: 'resolve'
}

const writes: Write[] = [
  { route: '/threads', method: 'POST', path: () => '/v1/threads', body: validInput(), ok: 201 },
  {
    route: '/threads/:id/comments',
    method: 'POST',
    path: (t) => `/v1/threads/${t.id}/comments`,
    body: { body: 'Hi' },
    ok: 201,
  },
  {
    route: '/comments/:id',
    method: 'PATCH',
    path: (t) => `/v1/comments/${t.comments[0].id}`,
    body: { body: 'Edited' },
    ok: 200,
    only: ['writer'],
  },
  {
    route: '/comments/:id',
    method: 'DELETE',
    path: (t) => `/v1/comments/${t.comments[0].id}`,
    ok: 204,
    only: ['writer', 'owner'],
  },
  {
    route: '/threads/:id',
    method: 'DELETE',
    path: (t) => `/v1/threads/${t.id}`,
    ok: 204,
    only: ['writer', 'owner'],
  },
  {
    route: '/threads/:id/position',
    method: 'PATCH',
    path: (t) => `/v1/threads/${t.id}/position`,
    body: move,
    ok: 200,
  },
  {
    route: '/threads/:id/position',
    method: 'PATCH',
    path: (t) => `/v1/threads/${t.id}/position`,
    body: refresh,
    ok: 204,
  },
  {
    route: '/threads/:id/resolve',
    method: 'POST',
    path: (t) => `/v1/threads/${t.id}/resolve`,
    body: {},
    ok: 200,
  },
  {
    route: '/threads/:id/reopen',
    method: 'POST',
    path: (t) => `/v1/threads/${t.id}/reopen`,
    body: {},
    ok: 200,
    before: 'resolve',
  },
  {
    route: '/threads/:id/resolved-changes',
    method: 'PUT',
    path: (t) => `/v1/threads/${t.id}/resolved-changes`,
    body: { changes: [] },
    ok: 200,
    before: 'resolve',
  },
  {
    route: '/comments/:id/reactions',
    method: 'PUT',
    path: (t) => `/v1/comments/${t.comments[0].id}/reactions`,
    body: { emoji: '👍' },
    ok: 200,
  },
  {
    route: '/comments/:id/reactions',
    method: 'DELETE',
    path: (t) => `/v1/comments/${t.comments[0].id}/reactions`,
    body: { emoji: '👍' },
    ok: 200,
  },
]

const ELSEWHERE = [
  'POST /session',
  'DELETE /session',
  'POST /guest',
  'PATCH /guest',
  'POST /blocks',
  'DELETE /blocks/:userId',
]

const send = (method: string, path: string, headers: Headers, body?: unknown) =>
  call(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })

let p: TestProject
let thread: ThreadDetail
let callers: Record<Caller, Headers>

beforeEach(async () => {
  p = await seedProject({ allowedOrigins: [ORIGIN] })
  const writer = await signIn(p)
  const owner = await signIn(p, { owner: true })
  const blocked = await signIn(p)
  thread = await (await send('POST', '/v1/threads', writer.headers, validInput())).json()
  await db(env).insert(blocks).values({
    workspaceId: 'default',
    userId: blocked.userId,
    blockedBy: owner.userId,
    createdAt: 0,
  })
  callers = {
    signedOut: headersFor(p, { device: writer.headers['X-Tack-Device'] }),
    writer: writer.headers,
    other: (await signIn(p)).headers,
    owner: owner.headers,
    blocked: blocked.headers,
  }
})

it('covers every write route', () => {
  const listed = new Set([...writes.map((w) => `${w.method} ${w.route}`), ...ELSEWHERE])
  const real = publicRoutes.routes
    .filter((r) => !['GET', 'ALL'].includes(r.method))
    .map((r) => `${r.method} ${r.path}`)
  expect(new Set(real)).toEqual(listed)
})

describe.each(writes)('$method $route', (write) => {
  const allowed = write.only ?? ['writer', 'other', 'owner']

  it.each<Caller>(['signedOut', 'writer', 'other', 'owner', 'blocked'])('as %s', async (caller) => {
    if (write.before) {
      const res = await send('POST', `/v1/threads/${thread.id}/resolve`, callers.other, {})
      expect(res.status).toBe(200)
    }
    const res = await send(write.method, write.path(thread), callers[caller], write.body)
    if (allowed.includes(caller)) {
      expect(res.status).toBe(write.ok)
      return
    }
    expect(res.status).toBe(403)
    const error = { signedOut: 'sign_in_required', blocked: 'blocked' }[caller as string]
    expect(await res.json()).toEqual({ error: error ?? 'not_yours' })
  })
})

describe.each(writes)('$method $route on a Tack for guests', (write) => {
  beforeEach(() => void Object.assign(env, { REVIEWERS: 'guests' }))
  afterEach(() => void Object.assign(env, { REVIEWERS: '' }))

  it.each(['writer', 'other', 'nameless'] as const)('as the %s guest', async (caller) => {
    const writer = await joinAsGuest(p)
    const guests = {
      writer: writer.headers,
      other: (await joinAsGuest(p, { name: 'Ben' })).headers,
      nameless: headersFor(p, { device: writer.headers['X-Tack-Device'] }),
    }
    const mine: ThreadDetail = await (
      await send('POST', '/v1/threads', guests.writer, validInput())
    ).json()
    if (write.before) await send('POST', `/v1/threads/${mine.id}/resolve`, guests.other, {})
    const res = await send(write.method, write.path(mine), guests[caller], write.body)
    const allowed = caller !== 'nameless' && (write.only ?? [caller]).includes(caller)
    expect(res.status).toBe(allowed ? write.ok : 403)
    if (caller === 'nameless') expect(await res.json()).toEqual({ error: 'sign_in_required' })
    else if (!allowed) expect(await res.json()).toEqual({ error: 'not_yours' })
  })
})

it.each<Caller>(['signedOut', 'writer', 'other', 'owner', 'blocked'])(
  'lets %s read',
  async (caller) => {
    for (const path of ['/v1/boot', '/v1/threads', `/v1/threads/${thread.id}`]) {
      expect((await call(path, { headers: callers[caller] })).status).toBe(200)
    }
  },
)

describe('what the owner can delete', () => {
  it("includes Claude's comment", async () => {
    const project = await getProjectById(env, 'default', p.id)
    if (!project) throw new Error('no project')
    const claude = { kind: 'token', tokenId: 't1', ownerName: 'Afnizar' } as const
    const comment = await addComment(env, project, claude, thread.id, 'On it')
    const path = `/v1/comments/${comment.id}`
    expect((await send('DELETE', path, callers.other)).status).toBe(403)
    expect((await send('DELETE', path, callers.owner)).status).toBe(204)
  })

  it('includes an old comment nobody has claimed', async () => {
    await db(env)
      .update(authors)
      .set({ userId: null, deviceId: 'old' })
      .where(eq(authors.id, thread.createdBy.id))
    const path = `/v1/threads/${thread.id}`
    expect((await send('DELETE', path, callers.other)).status).toBe(403)
    expect((await send('DELETE', path, callers.owner)).status).toBe(204)
  })

  it('stops at their own workspace', async () => {
    const outsider = await signIn(p)
    await db(env)
      .insert(members)
      .values({ workspaceId: 'other', userId: outsider.userId, role: 'owner', createdAt: 0 })
    const res = await send('DELETE', `/v1/threads/${thread.id}`, outsider.headers)
    expect(res.status).toBe(403)
  })
})

it('counts writes per person, whatever the device or address', async () => {
  const fresh = () => ({
    ...callers.other,
    'X-Tack-Device': crypto.randomUUID(),
    'CF-Connecting-IP': crypto.randomUUID(),
  })
  for (let i = 0; i < 30; i++) {
    expect((await send('POST', '/v1/threads', fresh(), {})).status).toBe(400)
  }
  expect((await send('POST', '/v1/threads', fresh(), {})).status).toBe(429)
  expect((await send('POST', '/v1/threads', callers.writer, {})).status).toBe(400)
})
