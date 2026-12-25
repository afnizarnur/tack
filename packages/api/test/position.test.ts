import { env } from 'cloudflare:workers'
import { type Anchor, NewThreadInput, type ThreadDetail, type ThreadSummary } from '@tack/shared'
import { describe, expect, it } from 'vitest'
import { getProjectById } from '../src/services/projects'
import { createThread } from '../src/services/threads'
import { call, seedProject, signIn, validInput } from './helpers'

const ORIGIN = 'https://proto.pages.dev'

async function setup() {
  const project = await seedProject({ allowedOrigins: [ORIGIN] })
  const mine = (await signIn(project)).headers
  const other = (await signIn(project, { name: 'Nico' })).headers
  const send = (method: string, path: string, body?: unknown, h = mine) =>
    call(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) })
  const created = await send('POST', '/v1/threads', validInput())
  const thread = await created.json<ThreadDetail>()
  const read = async () =>
    (await call(`/v1/threads/${thread.id}`, { headers: mine })).json<ThreadDetail>()
  const position = (body: unknown, h = other, id = thread.id) =>
    send('PATCH', `/v1/threads/${id}/position`, body, h)
  return { project, mine, other, send, thread, read, position }
}

const anchor: Anchor = {
  selector: 'main > button',
  text: 'Claim',
  index: 0,
  offsetX: 40,
  offsetY: 60,
  spot: { x: 0.5, y: 900 },
}

const move = (overrides: Record<string, unknown> = {}) => ({
  anchor,
  element: { text: 'Claim', values: {}, markup: '<button>Claim</button>' },
  pageUrl: `${ORIGIN}/claims/?state=b`,
  viewport: { width: 390, height: 844 },
  ...overrides,
})

const refresh = (overrides: Record<string, unknown> = {}) => ({
  spot: { x: 0.25, y: 120 },
  was: { selector: 'main > h1', offsetX: 10, offsetY: 20 },
  ...overrides,
})

describe('moving a pin', () => {
  it('lets anyone signed in move it, without counting as activity', async () => {
    const { thread, read, position } = await setup()
    const res = await position(move())
    expect(res.status).toBe(200)
    const moved = await read()
    expect(await res.json<ThreadDetail>()).toMatchObject({ id: thread.id, anchor })
    expect(moved).toMatchObject({
      anchor,
      element: { text: 'Claim' },
      pageUrl: `${ORIGIN}/claims/?state=b`,
      pagePath: '/claims',
      viewport: { width: 390, height: 844 },
      size: 'phone',
      lastActivityAt: thread.lastActivityAt,
      events: thread.events,
    })
  })

  it('refuses a page outside the project and an anchor with no spot', async () => {
    const { thread, read, position } = await setup()
    const { spot: _spot, ...noSpot } = anchor
    for (const body of [move({ pageUrl: 'https://evil.example/' }), move({ anchor: noSpot })]) {
      const res = await position(body)
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ error: 'invalid_input' })
    }
    expect((await read()).anchor).toEqual(thread.anchor)
  })
})

describe('refreshing a spot', () => {
  it('changes only the spot', async () => {
    const { thread, read, position } = await setup()
    expect((await position(refresh())).status).toBe(204)
    expect(await read()).toEqual({
      ...thread,
      anchor: { ...thread.anchor, spot: { x: 0.25, y: 120 } },
      comments: thread.comments,
    })
  })

  it('never overwrites a pin that was moved meanwhile', async () => {
    const { read, position } = await setup()
    await position(move())
    const res = await position(refresh())
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: 'moved' })
    expect((await read()).anchor).toEqual(anchor)
  })

  it('refuses a spot outside the page range', async () => {
    const { position } = await setup()
    expect((await position(refresh({ spot: { x: 1.2, y: 0 } }))).status).toBe(400)
    expect((await position(refresh({ spot: { x: 0, y: -1 } }))).status).toBe(400)
  })
})

it('answers 404 for a thread that is unknown, deleted or in another project', async () => {
  const { thread, mine, send, position } = await setup()
  const stranger = (await signIn(await seedProject({ allowedOrigins: [ORIGIN] }))).headers
  for (const body of [move(), refresh()]) {
    expect((await position(body, mine, crypto.randomUUID())).status).toBe(404)
    expect((await position(body, stranger)).status).toBe(404)
  }
  await send('DELETE', `/v1/threads/${thread.id}`)
  for (const body of [move(), refresh()]) expect((await position(body)).status).toBe(404)
})

describe('comment previews in the list', () => {
  it('carries the first and the latest live comment', async () => {
    const { thread, mine, other, send } = await setup()
    const list = async () =>
      (await (await call('/v1/threads', { headers: mine })).json<{ threads: ThreadSummary[] }>())
        .threads[0]
    const only = await list()
    expect(only.firstComment).toMatchObject({
      body: 'Needs work',
      author: { name: 'Rodrigo', isAgent: false, picture: null, signedIn: true },
    })
    expect(only.latestComment).toEqual(only.firstComment)

    const reply = (body: string) =>
      send('POST', `/v1/threads/${thread.id}/comments`, { body }, other)
    await reply('two')
    const third = await (await reply('three')).json<{ id: string }>()
    expect(await list()).toMatchObject({
      firstComment: { body: 'Needs work' },
      latestComment: { body: 'three', author: { name: 'Nico' } },
    })
    await send('DELETE', `/v1/comments/${third.id}`, undefined, other)
    expect((await list()).latestComment).toMatchObject({ body: 'two' })
  })

  it('works for more threads than one query can bind', async () => {
    const { project, mine } = await setup()
    const row = await getProjectById(env, 'default', project.id)
    if (!row) throw new Error('no project')
    const nico = {
      kind: 'user',
      userId: 'u1',
      name: 'Nico',
      picture: null,
      isOwner: false,
      guest: false,
    } as const
    for (let i = 0; i < 104; i++) {
      await createThread(env, row, nico, NewThreadInput.parse(validInput({ body: `n${i}` })))
    }
    const res = await call('/v1/threads?limit=500', { headers: mine })
    const { threads } = await res.json<{ threads: ThreadSummary[] }>()
    expect(threads.every((t) => t.firstComment !== null)).toBe(true)
    expect(threads).toHaveLength(105)
  })
})
