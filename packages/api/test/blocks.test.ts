import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { beforeEach, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { authors, projects } from '../src/db/schema'
import { newId } from '../src/lib/ids'
import { call, seedProject, signIn, type TestProject, validInput } from './helpers'

const NICO = 'nico@example.com'

type SignedIn = Awaited<ReturnType<typeof signIn>>

let p: TestProject
let owner: SignedIn
let nico: SignedIn

beforeEach(async () => {
  p = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
  owner = await signIn(p, { owner: true, email: 'owner@example.com' })
  nico = await signIn(p, { email: NICO, name: 'Nico' })
})

const send = (method: string, path: string, who: SignedIn, body?: unknown) =>
  call(path, {
    method,
    headers: who.headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })

const block = (authorId: string, who = owner) => send('POST', '/v1/blocks', who, { authorId })
const write = async (who: SignedIn) => (await send('POST', '/v1/threads', who, validInput())).status

it('stops someone everywhere in the workspace until unblocked', async () => {
  const second = await signIn(await seedProject({ allowedOrigins: ['https://proto.pages.dev'] }), {
    email: NICO,
  })
  const far = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
  await db(env).update(projects).set({ workspaceId: 'other' }).where(eq(projects.id, far.id))
  const elsewhere = await signIn(far, { email: NICO })

  expect((await block(nico.authorId)).status).toBe(204)
  expect((await block(nico.authorId)).status).toBe(204)
  expect(await write(nico)).toBe(403)
  expect(await write(second)).toBe(403)
  expect(await write(elsewhere)).toBe(201)
  const boot = await (await call('/v1/boot', { headers: nico.headers })).json<{
    me: { isBlocked: boolean }
  }>()
  expect(boot.me.isBlocked).toBe(true)

  const list = await send('GET', '/v1/blocks', owner)
  expect(await list.json()).toEqual({
    blocked: [{ userId: nico.userId, name: expect.any(String), picture: null, email: NICO }],
  })

  expect((await send('DELETE', `/v1/blocks/${nico.userId}`, owner)).status).toBe(204)
  expect(await write(nico)).toBe(201)
  expect(await (await send('GET', '/v1/blocks', owner)).json()).toEqual({ blocked: [] })
})

it('refuses to block the owner, Claude, an unclaimed author or nobody', async () => {
  const claude = newId()
  const unclaimed = newId()
  const base = { projectId: p.id, name: 'X', createdAt: 0 }
  await db(env)
    .insert(authors)
    .values([
      { ...base, id: claude, tokenId: 't1' },
      { ...base, id: unclaimed, deviceId: 'd1' },
    ])
  for (const id of [owner.authorId, claude, unclaimed, 'nope']) {
    const res = await block(id)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_input' })
  }
})

it('does not reach an author of another project', async () => {
  const other = await signIn(await seedProject(), { email: 'far@example.com' })
  expect((await block(other.authorId)).status).toBe(400)
  expect((await send('GET', `/v1/people/${other.authorId}`, owner)).status).toBe(404)
})

it('shows an email to the owner only', async () => {
  const path = `/v1/people/${nico.authorId}`
  expect(await (await send('GET', path, owner)).json()).toEqual({
    id: nico.authorId,
    name: 'Nico',
    email: NICO,
  })
  for (const res of [
    await send('GET', path, nico),
    await send('GET', '/v1/blocks', nico),
    await block(owner.authorId, nico),
    await send('DELETE', `/v1/blocks/${nico.userId}`, nico),
  ]) {
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'not_yours' })
  }
  await write(nico)
  const threads = await (await send('GET', '/v1/threads', owner)).text()
  expect(threads).not.toContain(NICO)
})
