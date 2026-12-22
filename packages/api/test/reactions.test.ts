import { env } from 'cloudflare:workers'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { type Comment, REACTIONS, type ThreadDetail } from '@tack/shared'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { authors, comments, reactions, threads } from '../src/db/schema'
import { newId } from '../src/lib/ids'
import { createServer } from '../src/mcp'
import { call, headersFor, seedProject, validInput } from './helpers'

async function setup() {
  const project = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
  const deviceA = headersFor(project)
  const deviceB = headersFor(project)
  const send = (method: string, path: string, body: unknown, h: Record<string, string>) =>
    call(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) })
  const post = (path: string, body: unknown, h = deviceA) => send('POST', path, body, h)
  const put = (path: string, body: unknown, h = deviceA) => send('PUT', path, body, h)
  const del = (path: string, body: unknown, h = deviceA) => send('DELETE', path, body, h)
  const getJson = async (path: string, h = deviceA) =>
    (await call(path, { headers: h })).json() as Promise<ThreadDetail>
  const thread = async () =>
    (await (await post('/v1/threads', validInput())).json()) as ThreadDetail
  return { project, deviceA, deviceB, post, put, del, getJson, thread }
}

async function connect(projectId: string) {
  const server = createServer({
    env,
    token: { tokenId: crypto.randomUUID(), ownerName: 'Afnizar' },
    baseUrl: 'https://tack.example.workers.dev',
  })
  const [a, b] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '0' })
  await Promise.all([server.connect(a), client.connect(b)])
  const run = async (name: string, args: Record<string, unknown>) =>
    JSON.parse(
      (
        (await client.callTool({ name, arguments: { projectId, ...args } })).content as {
          text: string
        }[]
      )[0].text,
    )
  return run
}

describe('reactions', () => {
  it('adds, dedupes, lists and removes reactions without touching activity', async () => {
    const { deviceA, deviceB, project, put, del, getJson, thread } = await setup()
    const t = await thread()
    const c = t.comments[0].id
    expect(t.createdBy.isAgent).toBe(false)

    let r = (await (
      await put(`/v1/comments/${c}/reactions`, { emoji: '👍' }, deviceA)
    ).json()) as Comment
    expect(r.reactions).toEqual([{ emoji: '👍', count: 1, mine: true, names: ['Rodrigo'] }])
    await put(`/v1/comments/${c}/reactions`, { emoji: '👍' }, deviceA)
    await put(`/v1/comments/${c}/reactions`, { emoji: '👍', authorName: 'Nico' }, deviceB)
    await put(`/v1/comments/${c}/reactions`, { emoji: '🎉', authorName: 'Nico' }, deviceB)

    const d = await getJson(`/v1/threads/${t.id}`, deviceB)
    expect(d.comments[0].reactions).toEqual([
      { emoji: '👍', count: 2, mine: true, names: ['Rodrigo', 'Nico'] },
      { emoji: '🎉', count: 1, mine: true, names: ['Nico'] },
    ])
    expect(d.lastActivityAt).toBe(t.lastActivityAt)
    expect(d.events.map((e) => e.type)).toEqual(['created'])

    const anon = await getJson(`/v1/threads/${t.id}`, headersFor(project))
    expect(anon.comments[0].reactions.map((x) => x.mine)).toEqual([false, false])

    r = (await (
      await del(`/v1/comments/${c}/reactions`, { emoji: '👍' }, deviceA)
    ).json()) as Comment
    expect(r.reactions.find((x) => x.emoji === '👍')).toMatchObject({ count: 1, mine: false })
    const again = await del(`/v1/comments/${c}/reactions`, { emoji: '👍' }, deviceA)
    expect(again.status).toBe(200)
    expect(((await again.json()) as Comment).reactions.find((x) => x.emoji === '👍')).toMatchObject(
      { count: 1 },
    )
    const rows = await db(env).select().from(reactions).where(eq(reactions.commentId, c))
    expect(rows).toHaveLength(2)
  })

  it('rejects bad emoji, a nameless new device and another project', async () => {
    const { project, deviceA, put, del, thread } = await setup()
    const t = await thread()
    const c = t.comments[0].id
    expect((await put(`/v1/comments/${c}/reactions`, { emoji: '🍕' }, deviceA)).status).toBe(400)
    expect((await del(`/v1/comments/${c}/reactions`, { emoji: '🍕' }, deviceA)).status).toBe(400)
    expect(
      (await put(`/v1/comments/${c}/reactions`, { emoji: '👍' }, headersFor(project))).status,
    ).toBe(400)
    expect(
      (
        await put(
          `/v1/comments/${c}/reactions`,
          { emoji: '👍', authorName: '  ' },
          headersFor(project),
        )
      ).status,
    ).toBe(400)
    const other = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
    expect(
      (
        await put(
          `/v1/comments/${c}/reactions`,
          { emoji: '👍', authorName: 'X' },
          headersFor(other),
        )
      ).status,
    ).toBe(404)
    expect(
      (await del(`/v1/comments/${c}/reactions`, { emoji: '👍' }, headersFor(other))).status,
    ).toBe(404)
  })

  it('round-trips the heart with its variation selector', async () => {
    const { deviceA, put, getJson, thread } = await setup()
    const t = await thread()
    const c = t.comments[0].id
    expect(REACTIONS[1]).toBe('\u2764\uFE0F')
    await put(`/v1/comments/${c}/reactions`, { emoji: '\u2764\uFE0F' }, deviceA)
    const stored = await db(env).select().from(reactions).where(eq(reactions.commentId, c))
    expect(stored[0].emoji).toBe('\u2764\uFE0F')
    expect((await getJson(`/v1/threads/${t.id}`)).comments[0].reactions[0].emoji).toBe(
      '\u2764\uFE0F',
    )
    expect((await put(`/v1/comments/${c}/reactions`, { emoji: '\u2764' }, deviceA)).status).toBe(
      400,
    )
  })

  it('returns 404 for a deleted comment and a deleted thread', async () => {
    const { deviceA, post, put, thread } = await setup()
    const t = await thread()
    const reply = (await (
      await post(`/v1/threads/${t.id}/comments`, { body: 'x', authorName: 'Rodrigo' })
    ).json()) as Comment
    await call(`/v1/comments/${reply.id}`, { method: 'DELETE', headers: deviceA })
    expect((await put(`/v1/comments/${reply.id}/reactions`, { emoji: '👍' })).status).toBe(404)
    await call(`/v1/threads/${t.id}`, { method: 'DELETE', headers: deviceA })
    expect((await put(`/v1/comments/${t.comments[0].id}/reactions`, { emoji: '👍' })).status).toBe(
      404,
    )
  })

  it('allows a reaction in a resolved thread', async () => {
    const { deviceA, post, put, thread } = await setup()
    const t = await thread()
    expect((await post(`/v1/threads/${t.id}/resolve`, {}, deviceA)).status).toBe(200)
    const res = await put(`/v1/comments/${t.comments[0].id}/reactions`, { emoji: '✅' })
    expect(res.status).toBe(200)
    expect(((await res.json()) as Comment).reactions[0]).toMatchObject({ emoji: '✅', count: 1 })
  })

  it('caps names at 10 while the count keeps counting, earliest first', async () => {
    const { deviceA, getJson, thread } = await setup()
    const t = await thread()
    const c = t.comments[0].id
    const projectId = (await db(env).select().from(threads).where(eq(threads.id, t.id)))[0]
      .projectId
    for (let i = 0; i < 12; i++) {
      const id = newId()
      await db(env)
        .insert(authors)
        .values({ id, projectId, name: `P${i}`, deviceId: `dev-${id}`, createdAt: 1 })
      await db(env)
        .insert(reactions)
        .values({ id: newId(), commentId: c, authorId: id, emoji: '🔥', createdAt: 1000 + i })
    }
    const d = await getJson(`/v1/threads/${t.id}`, deviceA)
    const fire = d.comments[0].reactions[0]
    expect(fire.count).toBe(12)
    expect(fire.names).toEqual(Array.from({ length: 10 }, (_, i) => `P${i}`))
  })

  it('does not return reactions of a deleted comment', async () => {
    const { deviceA, post, put, getJson, thread } = await setup()
    const t = await thread()
    const reply = (await (
      await post(`/v1/threads/${t.id}/comments`, { body: 'x', authorName: 'Rodrigo' })
    ).json()) as Comment
    await put(`/v1/comments/${reply.id}/reactions`, { emoji: '👀' })
    await db(env).update(comments).set({ deletedAt: Date.now() }).where(eq(comments.id, reply.id))
    const d = await getJson(`/v1/threads/${t.id}`, deviceA)
    expect(d.comments).toHaveLength(1)
    expect(d.comments[0].reactions).toEqual([])
  })

  it('reacts through the MCP as the agent and removes with on false', async () => {
    const { thread, project, getJson, deviceA } = await setup()
    const t = await thread()
    const c = t.comments[0].id
    const run = await connect(project.id)
    const reacted = await run('react', { commentId: c, emoji: '👀' })
    expect(reacted.reactions.find((x: { emoji: string }) => x.emoji === '👀')).toMatchObject({
      count: 1,
      names: ['Claude, for Afnizar'],
    })
    const replied = await run('reply', { threadId: t.id, body: 'On it' })
    expect(replied.author.isAgent).toBe(true)
    const removed = await run('react', { commentId: c, emoji: '👀', on: false })
    expect(removed.reactions).toEqual([])
    expect((await getJson(`/v1/threads/${t.id}`, deviceA)).comments[0].reactions).toEqual([])
    expect(await run('react', { commentId: 'nope', emoji: '👀' })).toEqual({ error: 'not_found' })
  })

  it('marks agent people in every place a person appears', async () => {
    const { thread, project } = await setup()
    const t = await thread()
    const run = await connect(project.id)
    await run('reply', { threadId: t.id, body: 'On it' })
    await run('resolve', { threadId: t.id })
    const d = await run('get_thread', { threadId: t.id })
    expect(d.createdBy.isAgent).toBe(false)
    expect(d.resolvedBy.isAgent).toBe(true)
    expect(d.comments.map((x: { author: { isAgent: boolean } }) => x.author.isAgent)).toEqual([
      false,
      true,
    ])
    expect(d.events.map((e: { actor: { isAgent: boolean } }) => e.actor.isAgent)).toEqual([
      false,
      true,
      true,
    ])
    const listed = await run('list_threads', { status: 'all' })
    expect(listed.threads[0].resolvedBy.isAgent).toBe(true)
    expect(listed.threads[0].createdBy.isAgent).toBe(false)
  })
})
