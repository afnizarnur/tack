import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { authors, comments, events, reactions, threads } from '../src/db/schema'
import { newId } from '../src/lib/ids'
import { claimAuthor } from '../src/services/claim'
import { countAuthors, seedProject } from './helpers'

const nico = { id: 'user-nico', name: 'Nico', picture: null, guest: false }
const rodrigo = { id: 'user-rodrigo', name: 'Rodrigo', picture: null, guest: false }

async function deviceAuthor(projectId: string, deviceId: string) {
  const id = newId()
  await db(env)
    .insert(authors)
    .values({ id, projectId, name: 'Typed name', deviceId, createdAt: 0 })
  return id
}

async function threadBy(projectId: string, authorId: string) {
  const threadId = newId()
  const commentId = newId()
  const d = db(env)
  await d.insert(threads).values({
    id: threadId,
    projectId,
    pagePath: '/',
    pageUrl: 'https://proto.pages.dev/',
    anchor: { selector: 'h1', text: '', offsetX: 0, offsetY: 0 },
    element: { text: '', values: {}, markup: '' },
    viewportWidth: 100,
    viewportHeight: 100,
    theme: 'light',
    userAgent: 'vitest',
    status: 'resolved',
    createdBy: authorId,
    createdAt: 0,
    lastActivityAt: 0,
    resolvedBy: authorId,
    resolvedAt: 0,
  })
  await d.insert(comments).values({ id: commentId, threadId, authorId, body: 'Hi', createdAt: 0 })
  await d
    .insert(events)
    .values({ id: newId(), threadId, actorId: authorId, type: 'created', createdAt: 0 })
  return { threadId, commentId }
}

const reactAs = (authorId: string, commentId: string, emoji: string) =>
  db(env).insert(reactions).values({ id: newId(), commentId, authorId, emoji, createdAt: 0 })

describe('claimAuthor', () => {
  it('creates an author when there is nothing to claim', async () => {
    const p = await seedProject()
    const person = await claimAuthor(env, { projectId: p.id, deviceId: 'd1', user: nico })
    expect(person).toMatchObject({ name: 'Nico', signedIn: true, isAgent: false })
    const again = await claimAuthor(env, { projectId: p.id, deviceId: 'd2', user: nico })
    expect(again.id).toBe(person.id)
    expect(await countAuthors(p.id)).toBe(1)
  })

  it('takes over the author of this browser and keeps its id', async () => {
    const p = await seedProject()
    const old = await deviceAuthor(p.id, 'd1')
    const person = await claimAuthor(env, { projectId: p.id, deviceId: 'd1', user: nico })
    expect(person).toMatchObject({ id: old, name: 'Nico' })
    const [row] = await db(env).select().from(authors)
    expect(row).toMatchObject({ userId: nico.id, deviceId: null })
  })

  it('merges the comments of a second browser', async () => {
    const p = await seedProject()
    const mine = await claimAuthor(env, { projectId: p.id, deviceId: 'd1', user: nico })
    const old = await deviceAuthor(p.id, 'd2')
    const { commentId } = await threadBy(p.id, old)
    await reactAs(mine.id, commentId, '👍')
    await reactAs(old, commentId, '👍')
    await reactAs(old, commentId, '🎉')

    const person = await claimAuthor(env, { projectId: p.id, deviceId: 'd2', user: nico })

    expect(person.id).toBe(mine.id)
    const d = db(env)
    expect((await d.select().from(threads))[0]).toMatchObject({
      createdBy: mine.id,
      resolvedBy: mine.id,
    })
    expect((await d.select().from(comments))[0].authorId).toBe(mine.id)
    expect((await d.select().from(events))[0].actorId).toBe(mine.id)
    const left = await d.select().from(reactions)
    expect(left.map((r) => [r.authorId, r.emoji]).sort()).toEqual(
      [
        [mine.id, '👍'],
        [mine.id, '🎉'],
      ].sort(),
    )
    expect(await countAuthors(p.id)).toBe(1)
  })

  it('gives a second person on the same browser nothing', async () => {
    const p = await seedProject()
    const old = await deviceAuthor(p.id, 'd1')
    await claimAuthor(env, { projectId: p.id, deviceId: 'd1', user: nico })
    const second = await claimAuthor(env, { projectId: p.id, deviceId: 'd1', user: rodrigo })
    expect(second.id).not.toBe(old)
  })

  it('leaves the same browser alone in another project', async () => {
    const p = await seedProject()
    const other = await seedProject()
    const old = await deviceAuthor(other.id, 'd1')
    await claimAuthor(env, { projectId: p.id, deviceId: 'd1', user: nico })
    const rows = await db(env).select().from(authors)
    expect(rows.find((r) => r.id === old)).toMatchObject({ deviceId: 'd1', userId: null })
  })

  it('ends with one author when two windows claim at once', async () => {
    const p = await seedProject()
    await deviceAuthor(p.id, 'd1')
    const claim = () => claimAuthor(env, { projectId: p.id, deviceId: 'd1', user: nico })
    const [a, b] = await Promise.all([claim(), claim()])
    expect(a.id).toBe(b.id)
    expect(await countAuthors(p.id)).toBe(1)
  })
})
