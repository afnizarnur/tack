import { env } from 'cloudflare:workers'
import type { Thread, ThreadDetail } from '@tack/shared'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { comments, events } from '../src/db/schema'
import { call, headersFor, seedProject, validInput } from './helpers'

type Json = ThreadDetail & { threads: Thread[]; error: string }

async function setup() {
  const project = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
  const deviceA = headersFor(project)
  const deviceB = headersFor(project)
  const send = (method: string, path: string, body: unknown, h: Record<string, string>) =>
    call(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) })
  const post = (path: string, body: unknown, h = deviceA) => send('POST', path, body, h)
  const put = (path: string, body: unknown, h = deviceA) => send('PUT', path, body, h)
  const getJson = async (path: string, h = deviceA) =>
    (await call(path, { headers: h })).json() as Promise<Json>
  const thread = async (overrides: Record<string, unknown> = {}, h = deviceA) =>
    (await post('/v1/threads', validInput(overrides), h)).json() as Promise<Json>
  return { project, deviceA, deviceB, post, put, getJson, thread }
}

async function eventRows(threadId: string, type: string) {
  return db(env)
    .select()
    .from(events)
    .where(eq(events.threadId, threadId))
    .then((rows) => rows.filter((e) => e.type === type))
}

const changes = [{ property: 'padding', before: '12px', after: '16px' }]

describe('resolve, reopen and saved changes', () => {
  it('resolves, reopens and saves changes once', async () => {
    const { deviceA, deviceB, post, put, getJson, thread } = await setup()
    const t = await thread()

    const r = (await (
      await post(
        `/v1/threads/${t.id}/resolve`,
        { changes, deployVersion: 'v2', authorName: 'Nico' },
        deviceB,
      )
    ).json()) as Json
    expect(r).toMatchObject({
      status: 'resolved',
      resolvedVersion: 'v2',
      resolvedChanges: changes,
      resolvedBy: { name: 'Nico' },
    })
    expect((await getJson('/v1/threads')).threads).toHaveLength(0)
    expect((await getJson('/v1/threads?status=resolved')).threads).toHaveLength(1)
    expect((await post(`/v1/threads/${t.id}/resolve`, {}, deviceB)).status).toBe(409)

    const o = (await (await post(`/v1/threads/${t.id}/reopen`, {}, deviceA)).json()) as Json
    expect(o).toMatchObject({
      status: 'open',
      resolvedBy: null,
      resolvedAt: null,
      resolvedVersion: null,
      resolvedChanges: null,
    })
    expect(o.events.map((e) => e.type)).toEqual(['created', 'resolved', 'reopened'])
    const again = await post(`/v1/threads/${t.id}/reopen`, {}, deviceA)
    expect(again.status).toBe(409)
    expect(((await again.json()) as Json).error).toBe('not_resolved')

    const bare = (await (await post(`/v1/threads/${t.id}/resolve`, {}, deviceB)).json()) as Json
    expect(bare.resolvedChanges).toBeNull()
    expect(bare.resolvedVersion).toBeNull()
    const saved = await put(`/v1/threads/${t.id}/resolved-changes`, { changes })
    expect(saved.status).toBe(200)
    const after = (await saved.json()) as Json
    expect(after.resolvedChanges).toEqual(changes)
    expect(after.events.map((e) => e.type)).toEqual(['created', 'resolved', 'reopened', 'resolved'])
    expect(after.lastActivityAt).toBe(bare.lastActivityAt)
    const second = await put(`/v1/threads/${t.id}/resolved-changes`, { changes: [] })
    expect(second.status).toBe(409)
    expect(((await second.json()) as Json).error).toBe('changes_already_saved')

    const keep = await thread({ kind: 'keep' })
    const k = await post(`/v1/threads/${keep.id}/resolve`, {})
    expect(k.status).toBe(409)
    expect(((await k.json()) as Json).error).toBe('keep_cannot_resolve')
  })

  it('does not find another project thread', async () => {
    const { thread, post, put } = await setup()
    const other = await setup()
    const t = await thread()
    expect((await post(`/v1/threads/${t.id}/resolve`, {}, other.deviceA)).status).toBe(404)
    expect((await post(`/v1/threads/${t.id}/reopen`, {}, other.deviceA)).status).toBe(404)
    expect(
      (await put(`/v1/threads/${t.id}/resolved-changes`, { changes }, other.deviceA)).status,
    ).toBe(404)
  })

  it('needs a name from a device with no author', async () => {
    const { project, post, thread } = await setup()
    const t = await thread()
    const stranger = headersFor(project)
    const r = await post(`/v1/threads/${t.id}/resolve`, {}, stranger)
    expect(r.status).toBe(400)
    expect(((await r.json()) as Json).error).toBe('invalid_input')
    expect((await post(`/v1/threads/${t.id}/resolve`, { authorName: '  ' }, stranger)).status).toBe(
      400,
    )
  })

  it('rejects bad changes and deploy versions', async () => {
    const { post, thread } = await setup()
    const t = await thread()
    const path = `/v1/threads/${t.id}/resolve`
    const many = Array.from({ length: 51 }, () => changes[0])
    expect((await post(path, { changes: many })).status).toBe(400)
    expect(
      (await post(path, { changes: [{ ...changes[0], property: 'p'.repeat(101) }] })).status,
    ).toBe(400)
    expect(
      (await post(path, { changes: [{ ...changes[0], before: 'x'.repeat(2001) }] })).status,
    ).toBe(400)
    expect(
      (await post(path, { changes: [{ ...changes[0], after: 'x'.repeat(2001) }] })).status,
    ).toBe(400)
    expect((await post(path, { deployVersion: 'v'.repeat(201) })).status).toBe(400)
    expect((await post(path, { changes: [{ property: 'a' }] })).status).toBe(400)
    expect((await post(path, { changes: Array(50).fill(changes[0]) })).status).toBe(200)
  })

  it('stores an empty changes array as empty, not null', async () => {
    const { post, put, thread } = await setup()
    const t = await thread()
    const r = (await (await post(`/v1/threads/${t.id}/resolve`, { changes: [] })).json()) as Json
    expect(r.resolvedChanges).toEqual([])
    const later = await put(`/v1/threads/${t.id}/resolved-changes`, { changes })
    expect(later.status).toBe(409)
    expect(((await later.json()) as Json).error).toBe('changes_already_saved')
  })

  it('refuses to save changes on an open thread or with bad input', async () => {
    const { post, put, thread } = await setup()
    const t = await thread()
    const open = await put(`/v1/threads/${t.id}/resolved-changes`, { changes })
    expect(open.status).toBe(409)
    expect(((await open.json()) as Json).error).toBe('not_resolved')
    await post(`/v1/threads/${t.id}/resolve`, {})
    expect((await put(`/v1/threads/${t.id}/resolved-changes`, {})).status).toBe(400)
    expect((await put(`/v1/threads/${t.id}/resolved-changes`, { changes: 'x' })).status).toBe(400)
  })

  it('only one of two concurrent resolves succeeds', async () => {
    const { deviceA, deviceB, post, thread } = await setup()
    const t = await thread()
    const results = await Promise.all([
      post(`/v1/threads/${t.id}/resolve`, {}, deviceA),
      post(`/v1/threads/${t.id}/resolve`, { authorName: 'Nico' }, deviceB),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
    const d = (await (await call(`/v1/threads/${t.id}`, { headers: deviceA })).json()) as Json
    expect(d.events.filter((e) => e.type === 'resolved')).toHaveLength(1)
  })

  it('orders rows from the same millisecond by insertion, not by id', async () => {
    const { deviceA, thread, getJson } = await setup()
    const t = await thread()
    const at = Date.now() + 1000
    const actorId = t.createdBy.id
    await db(env)
      .insert(events)
      .values([
        { id: 'zzz', threadId: t.id, actorId, type: 'resolved', createdAt: at },
        { id: 'aaa', threadId: t.id, actorId, type: 'reopened', createdAt: at },
      ])
    await db(env)
      .insert(comments)
      .values([
        { id: 'zzz-c', threadId: t.id, authorId: actorId, body: 'first', createdAt: at },
        { id: 'aaa-c', threadId: t.id, authorId: actorId, body: 'second', createdAt: at },
      ])
    const d = await getJson(`/v1/threads/${t.id}`, deviceA)
    expect(d.events.map((e) => e.type)).toEqual(['created', 'resolved', 'reopened'])
    expect(d.comments.map((c) => c.body)).toEqual(['Needs work', 'first', 'second'])
  })

  it('writes exactly one resolved event, even after a failed second resolve', async () => {
    const { post, thread } = await setup()
    const t = await thread()
    await post(`/v1/threads/${t.id}/resolve`, {})
    expect((await post(`/v1/threads/${t.id}/resolve`, {})).status).toBe(409)
    expect(await eventRows(t.id, 'resolved')).toHaveLength(1)
  })

  it('writes one reopened event when two reopens race', async () => {
    const { deviceA, deviceB, post, thread } = await setup()
    const t = await thread()
    await post(`/v1/threads/${t.id}/resolve`, {})
    await post(`/v1/threads/${t.id}/resolve`, { authorName: 'Nico' }, deviceB).catch(() => {})
    const results = await Promise.all([
      post(`/v1/threads/${t.id}/reopen`, {}, deviceA),
      post(`/v1/threads/${t.id}/reopen`, { authorName: 'Nico' }, deviceB),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
    expect(await eventRows(t.id, 'reopened')).toHaveLength(1)
  })

  it('keeps what reopen clears in the reopened event meta', async () => {
    const { post, thread } = await setup()
    const t = await thread()
    await post(`/v1/threads/${t.id}/resolve`, { changes, deployVersion: 'v2' })
    const o = (await (await post(`/v1/threads/${t.id}/reopen`, {})).json()) as Json
    expect(o).toMatchObject({ resolvedVersion: null, resolvedChanges: null })
    const [row] = await eventRows(t.id, 'reopened')
    expect(row.meta).toEqual({ resolvedVersion: 'v2', resolvedChanges: changes })
    expect(JSON.stringify(o.events)).not.toContain('meta')

    await post(`/v1/threads/${t.id}/resolve`, {})
    await post(`/v1/threads/${t.id}/reopen`, {})
    const rows = await eventRows(t.id, 'reopened')
    expect(rows[1].meta).toEqual({ resolvedVersion: null, resolvedChanges: null })
  })

  it('rejects malformed JSON but accepts no body', async () => {
    const { deviceA, thread } = await setup()
    const t = await thread()
    for (const path of ['resolve', 'reopen']) {
      const r = await call(`/v1/threads/${t.id}/${path}`, {
        method: 'POST',
        headers: deviceA,
        body: '{nope',
      })
      expect(r.status).toBe(400)
      expect(((await r.json()) as Json).error).toBe('invalid_input')
    }
    expect(await eventRows(t.id, 'resolved')).toHaveLength(0)
    const none = await call(`/v1/threads/${t.id}/resolve`, { method: 'POST', headers: deviceA })
    expect(none.status).toBe(200)
    const reopen = await call(`/v1/threads/${t.id}/reopen`, { method: 'POST', headers: deviceA })
    expect(reopen.status).toBe(200)
  })

  it('stores a blank deployVersion as null', async () => {
    const { post, thread } = await setup()
    const t = await thread()
    const r = (await (
      await post(`/v1/threads/${t.id}/resolve`, { deployVersion: '  ' })
    ).json()) as Json
    expect(r.resolvedVersion).toBeNull()
  })
})
