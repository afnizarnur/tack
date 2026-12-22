import { env } from 'cloudflare:workers'
import type { ThreadDetail } from '@stet/shared'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { comments, events, threads } from '../src/db/schema'
import { call, headersFor, seedProject, validInput } from './helpers'

type Json = { body: string; editedAt: number | null; error: string }

const readJson = <T = Json>(r: Response) => r.json() as Promise<T>

async function setup() {
  const project = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
  const deviceA = headersFor(project)
  const deviceB = headersFor(project)
  const send = (method: string, path: string, body: unknown, h: Record<string, string>) =>
    call(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) })
  const post = (path: string, body: unknown, h = deviceA) => send('POST', path, body, h)
  const patch = (path: string, body: unknown, h = deviceA) => send('PATCH', path, body, h)
  const del = (path: string, h = deviceA) => send('DELETE', path, undefined, h)
  const getJson = async (path: string, h = deviceA) =>
    readJson<ThreadDetail & { threads: unknown[] }>(await call(path, { headers: h }))
  const thread = async (h = deviceA) =>
    readJson<ThreadDetail>(await post('/v1/threads', validInput(), h))
  return { project, deviceA, deviceB, post, patch, del, getJson, thread }
}

async function rawCommentRow(id: string) {
  return (await db(env).select().from(comments).where(eq(comments.id, id)))[0]
}

describe('replies, edits and deletes', () => {
  it('replies, edits and deletes comments, then deletes the thread', async () => {
    const { deviceA, deviceB, post, patch, del, getJson, thread } = await setup()
    const t = await thread()

    const reply = await post(
      `/v1/threads/${t.id}/comments`,
      { body: 'Agree', authorName: 'Nico' },
      deviceB,
    )
    expect(reply.status).toBe(201)
    let d = await getJson(`/v1/threads/${t.id}`)
    expect(d.commentCount).toBe(2)
    expect(d.events.map((e) => e.type)).toEqual(['created', 'replied'])
    expect(d.lastActivityAt).toBeGreaterThanOrEqual(d.createdAt)

    const c = (await readJson<{ id: string }>(reply)).id
    expect((await patch(`/v1/comments/${c}`, { body: 'Agreed' }, deviceA)).status).toBe(403)
    const edited = await readJson(await patch(`/v1/comments/${c}`, { body: 'Agreed' }, deviceB))
    expect(edited.body).toBe('Agreed')
    expect(edited.editedAt).not.toBeNull()

    expect((await del(`/v1/comments/${c}`, deviceA)).status).toBe(403)
    expect((await del(`/v1/comments/${c}`, deviceB)).status).toBe(204)
    d = await getJson(`/v1/threads/${t.id}`)
    expect(d.comments).toHaveLength(1)
    expect(d.events.map((e) => e.type)).toEqual(['created', 'replied', 'edited', 'deleted'])
    expect(await rawCommentRow(c)).toMatchObject({ body: 'Agreed' })
    expect((await rawCommentRow(c)).deletedAt).not.toBeNull()

    expect((await del(`/v1/threads/${t.id}`, deviceB)).status).toBe(403)
    expect((await del(`/v1/threads/${t.id}`, deviceA)).status).toBe(204)
    expect((await call(`/v1/threads/${t.id}`, { headers: deviceA })).status).toBe(404)
    expect((await getJson('/v1/threads?status=all')).threads).toHaveLength(0)
  })

  it('drops commentCount after a comment is deleted', async () => {
    const { deviceB, post, del, getJson, thread } = await setup()
    const t = await thread()
    const reply = await readJson<{ id: string }>(
      await post(`/v1/threads/${t.id}/comments`, { body: 'Hi', authorName: 'Nico' }, deviceB),
    )
    expect((await getJson(`/v1/threads/${t.id}`)).commentCount).toBe(2)
    await del(`/v1/comments/${reply.id}`, deviceB)
    expect((await getJson(`/v1/threads/${t.id}`)).commentCount).toBe(1)
  })

  it('deleting the only comment deletes the thread', async () => {
    const { del, thread, deviceA } = await setup()
    const t = await thread()
    expect((await del(`/v1/comments/${t.comments[0].id}`)).status).toBe(204)
    expect((await call(`/v1/threads/${t.id}`, { headers: deviceA })).status).toBe(404)
    for (const status of ['open', 'resolved', 'all']) {
      const list = await readJson<{ threads: { id: string }[] }>(
        await call(`/v1/threads?status=${status}`, { headers: deviceA }),
      )
      expect(list.threads.map((x) => x.id)).not.toContain(t.id)
    }
    const row = (await db(env).select().from(threads).where(eq(threads.id, t.id)))[0]
    expect(row.deletedAt).not.toBeNull()
    const types = (await db(env).select().from(events).where(eq(events.threadId, t.id))).map(
      (e) => e.type,
    )
    expect(types).toEqual(['created', 'deleted', 'deleted'])
  })

  it('deleting one of two comments keeps the thread, even the first one', async () => {
    const { deviceB, post, del, getJson, thread } = await setup()
    const t = await thread()
    await post(`/v1/threads/${t.id}/comments`, { body: 'Agree', authorName: 'Nico' }, deviceB)
    expect((await del(`/v1/comments/${t.comments[0].id}`)).status).toBe(204)
    const d = await getJson(`/v1/threads/${t.id}`)
    expect(d.comments.map((c) => c.body)).toEqual(['Agree'])
    expect(d.commentCount).toBe(1)
  })

  it('keeps a resolved thread resolved when replied to', async () => {
    const { deviceB, post, getJson, thread } = await setup()
    const t = await thread()
    await db(env).update(threads).set({ status: 'resolved' }).where(eq(threads.id, t.id))
    const r = await post(
      `/v1/threads/${t.id}/comments`,
      { body: 'Still ok', authorName: 'Nico' },
      deviceB,
    )
    expect(r.status).toBe(201)
    expect((await getJson(`/v1/threads/${t.id}`)).status).toBe('resolved')
  })

  it('returns 404 for a deleted thread, unknown ids and other projects', async () => {
    const { post, patch, del, thread, deviceA } = await setup()
    const other = await setup()
    const t = await thread()
    const otherThread = await other.thread()
    const otherComment = otherThread.comments[0].id

    expect((await del(`/v1/threads/${t.id}`)).status).toBe(204)
    expect(
      (await post(`/v1/threads/${t.id}/comments`, { body: 'x', authorName: 'N' })).status,
    ).toBe(404)
    expect((await post('/v1/threads/nope/comments', { body: 'x', authorName: 'N' })).status).toBe(
      404,
    )
    expect(
      (await post(`/v1/threads/${otherThread.id}/comments`, { body: 'x', authorName: 'N' })).status,
    ).toBe(404)
    expect((await patch(`/v1/comments/${otherComment}`, { body: 'x' }, deviceA)).status).toBe(404)
    expect((await del(`/v1/comments/${otherComment}`, deviceA)).status).toBe(404)
    expect((await del(`/v1/threads/${otherThread.id}`, deviceA)).status).toBe(404)
    expect((await patch('/v1/comments/nope', { body: 'x' })).status).toBe(404)
    expect((await del('/v1/comments/nope')).status).toBe(404)
  })

  it('returns 404 when editing or deleting a comment twice', async () => {
    const { patch, del, thread } = await setup()
    const t = await thread()
    const id = t.comments[0].id
    expect((await del(`/v1/comments/${id}`)).status).toBe(204)
    expect((await del(`/v1/comments/${id}`)).status).toBe(404)
    expect((await patch(`/v1/comments/${id}`, { body: 'x' })).status).toBe(404)
  })

  it('gives 403 not_yours to a device with no author row', async () => {
    const { project, patch, del, thread } = await setup()
    const t = await thread()
    const stranger = headersFor(project)
    const r = await patch(`/v1/comments/${t.comments[0].id}`, { body: 'x' }, stranger)
    expect(r.status).toBe(403)
    expect(await readJson(r)).toMatchObject({ error: 'not_yours' })
    expect((await del(`/v1/threads/${t.id}`, stranger)).status).toBe(403)
  })

  it('validates reply and edit bodies and the reply name', async () => {
    const { post, patch, thread } = await setup()
    const t = await thread()
    const path = `/v1/threads/${t.id}/comments`
    for (const body of [
      { body: '   ', authorName: 'N' },
      { body: '', authorName: 'N' },
      { body: 'x'.repeat(5001), authorName: 'N' },
      { body: 'ok', authorName: '  ' },
      { body: 'ok', authorName: 'n'.repeat(61) },
      { body: 'ok' },
    ]) {
      const r = await post(path, body)
      expect(r.status).toBe(400)
      expect(await readJson(r)).toMatchObject({ error: 'invalid_input' })
    }
    expect((await post(path, { body: '  trimmed  ', authorName: ' N ' })).status).toBe(201)
    const id = t.comments[0].id
    expect((await patch(`/v1/comments/${id}`, { body: '  ' })).status).toBe(400)
    expect((await patch(`/v1/comments/${id}`, { body: 'x'.repeat(5001) })).status).toBe(400)
    const ok = await readJson(await patch(`/v1/comments/${id}`, { body: '  edited  ' }))
    expect(ok.body).toBe('edited')
  })
})

describe('renaming yourself', () => {
  it("changes the name on your own comments and nobody else's", async () => {
    const { deviceB, post, patch, getJson, thread } = await setup()
    const t = await thread()
    await post(`/v1/threads/${t.id}/comments`, { body: 'Agree', authorName: 'Nico' }, deviceB)

    const res = await patch('/v1/me', { authorName: '  Nicolas ' }, deviceB)
    expect(res.status).toBe(200)
    expect(await readJson<{ name: string }>(res)).toMatchObject({ name: 'Nicolas' })

    const names = (await getJson(`/v1/threads/${t.id}`)).comments.map((c) => c.author.name)
    expect(names).toEqual([t.createdBy.name, 'Nicolas'])
  })

  it('refuses an empty or overlong name', async () => {
    const { patch } = await setup()
    expect((await patch('/v1/me', { authorName: '  ' })).status).toBe(400)
    expect((await patch('/v1/me', { authorName: 'n'.repeat(61) })).status).toBe(400)
  })
})
