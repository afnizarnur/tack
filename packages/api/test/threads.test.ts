import type { ThreadDetail } from '@stet/shared'
import { describe, expect, it } from 'vitest'
import { call, countAuthors, headersFor, seedProject, validInput } from './helpers'

type Body = ThreadDetail & {
  threads: ThreadDetail[]
  error: string
  author: { name: string } | null
}

async function setup() {
  const project = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
  const mine = headersFor(project)
  const otherDevice = headersFor(project)
  const post = (path: string, body: unknown, h = mine) =>
    call(path, { method: 'POST', headers: h, body: JSON.stringify(body) })
  const getJson = async (path: string, h = mine) => (await call(path, { headers: h })).json<Body>()
  return { project, mine, otherDevice, post, getJson }
}

describe('threads', () => {
  it('creates, lists and reads threads', async () => {
    const { project, otherDevice, post, getJson } = await setup()
    const created = await post(
      '/v1/threads',
      validInput({
        pageUrl: 'https://proto.pages.dev/profile/?option=b',
        viewport: { width: 390, height: 844 },
        kind: 'copy',
        body: 'Too long',
        authorName: 'Rodrigo',
      }),
    )
    expect(created.status).toBe(201)
    const t = await created.json<Body>()
    expect(t.pagePath).toBe('/profile')
    expect(t.pageUrl).toBe('https://proto.pages.dev/profile/?option=b')
    expect(t.size).toBe('phone')
    expect(t.status).toBe('open')
    expect(t.deployVersion).toBeNull()
    expect(t.commentCount).toBe(1)
    expect(t.comments).toHaveLength(1)
    expect(t.comments[0]).toMatchObject({
      body: 'Too long',
      mine: true,
      author: { name: 'Rodrigo' },
    })
    expect(t.events.map((e: { type: string }) => e.type)).toEqual(['created'])

    expect((await getJson('/v1/boot')).author).toMatchObject({
      id: t.createdBy.id,
      name: 'Rodrigo',
    })
    expect((await getJson('/v1/boot', otherDevice)).author).toBeNull()

    await post('/v1/threads', validInput({ authorName: 'Rodrigo N' }))
    expect(await countAuthors(project.id)).toBe(1)
    expect((await getJson(`/v1/threads/${t.id}`)).createdBy.name).toBe('Rodrigo N')

    expect((await getJson('/v1/threads')).threads).toHaveLength(2)
    expect((await getJson('/v1/threads?path=/profile')).threads).toHaveLength(1)
    expect((await getJson('/v1/threads?kind=copy')).threads).toHaveLength(1)
    expect((await getJson('/v1/threads?status=resolved')).threads).toHaveLength(0)
    expect((await getJson('/v1/threads?status=all')).threads).toHaveLength(2)

    expect((await getJson(`/v1/threads/${t.id}`, otherDevice)).comments[0].mine).toBe(false)
    expect((await getJson(`/v1/threads/${t.id}`)).comments[0].mine).toBe(true)
  })

  it('orders the list by newest activity first', async () => {
    const { post, getJson } = await setup()
    const a = await (await post('/v1/threads', validInput({ body: 'first' }))).json<Body>()
    const b = await (await post('/v1/threads', validInput({ body: 'second' }))).json<Body>()
    const ids = (await getJson('/v1/threads')).threads.map((x: { id: string }) => x.id)
    expect(ids).toEqual([b.id, a.id])
  })

  it('caps element text and markup and enforces body and name limits', async () => {
    const { post } = await setup()
    const big = await post(
      '/v1/threads',
      validInput({
        element: { text: 'x'.repeat(900), values: {}, markup: `<div>${'y'.repeat(9000)}` },
      }),
    )
    const bigT = await big.json<Body>()
    expect(bigT.element.text).toHaveLength(500)
    expect(bigT.element.markup).toHaveLength(4096)
    expect((await post('/v1/threads', validInput({ body: 'z'.repeat(5001) }))).status).toBe(400)
    expect((await post('/v1/threads', validInput({ authorName: '' }))).status).toBe(400)
    expect(
      (await post('/v1/threads', validInput({ body: 'Rapi 👍', authorName: 'Nico é' }))).status,
    ).toBe(201)
  })

  it('rejects bad input with 400 invalid_input', async () => {
    const { mine, post } = await setup()
    for (const body of [
      validInput({ body: '   \n ' }),
      validInput({ authorName: '   ' }),
      validInput({ pageUrl: 'not a url' }),
      validInput({ kind: 'nope' }),
    ]) {
      const res = await post('/v1/threads', body)
      expect(res.status).toBe(400)
      expect((await res.json<{ error: string }>()).error).toBe('invalid_input')
    }
    const malformed = await call('/v1/threads', { method: 'POST', headers: mine, body: '{nope' })
    expect(malformed.status).toBe(400)
    expect((await malformed.json<{ error: string }>()).error).toBe('invalid_input')
  })

  it('rejects an unknown kind or status filter', async () => {
    const { getJson, mine } = await setup()
    expect((await call('/v1/threads?kind=nope', { headers: mine })).status).toBe(400)
    expect((await call('/v1/threads?status=nope', { headers: mine })).status).toBe(400)
    expect((await getJson('/v1/threads')).threads).toEqual([])
  })

  it('keeps projects apart', async () => {
    const { post, getJson } = await setup()
    const t = await (await post('/v1/threads', validInput())).json<Body>()
    const other = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
    const res = await call(`/v1/threads/${t.id}`, { headers: headersFor(other) })
    expect(res.status).toBe(404)
    expect((await call('/v1/threads/missing', { headers: headersFor(other) })).status).toBe(404)
    expect(
      (await (await call('/v1/threads', { headers: headersFor(other) })).json<Body>()).threads,
    ).toEqual([])
    expect((await getJson('/v1/threads')).threads).toHaveLength(1)
  })
})
