import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { comments, invites, projects, threads } from '../src/db/schema'
import { newId } from '../src/lib/ids'
import { acceptInvite, createInvite, createTokenLink, revokeInvite } from '../src/services/invites'
import { getPeople, getPrototypes } from '../src/services/overview'
import { seedProject } from './helpers'

const P = 'https://p.example.com'

let clock = 0
beforeEach(() => {
  clock = 1_000
})

/** Later calls are newer. */
async function seedThread(
  projectId: string,
  over: { pageUrl?: string; status?: string; deleted?: boolean } = {},
): Promise<number> {
  clock += 1
  const id = newId()
  const pageUrl = over.pageUrl ?? `${P}/`
  await db(env)
    .insert(comments)
    .values({ id: newId(), threadId: id, authorId: 'someone', body: 'hi', createdAt: clock })
  await db(env)
    .insert(threads)
    .values({
      id,
      projectId,
      pagePath: new URL(pageUrl).pathname,
      pageUrl,
      anchor: { selector: 'h1', text: '', offsetX: 0, offsetY: 0 },
      element: { text: '', values: {}, markup: '' },
      viewportWidth: 1280,
      viewportHeight: 800,
      theme: 'light',
      userAgent: 'vitest',
      status: over.status ?? 'open',
      createdBy: 'someone',
      createdAt: clock,
      lastActivityAt: clock,
      deletedAt: over.deleted ? clock : null,
    })
  return clock
}

const saveAddress = (id: string, address: string) =>
  db(env).update(projects).set({ address }).where(eq(projects.id, id))

const madeAt = (id: string, createdAt: number) =>
  db(env).update(projects).set({ createdAt }).where(eq(projects.id, id))

describe('your prototypes', () => {
  it('come by latest activity, then the newest without comments', async () => {
    const quietOld = await seedProject({ name: 'quiet old' })
    const quietNew = await seedProject({ name: 'quiet new' })
    await madeAt(quietOld.id, 1)
    await madeAt(quietNew.id, 2)
    const first = await seedProject({ name: 'first' })
    const second = await seedProject({ name: 'second' })
    await seedThread(second.id)
    await seedThread(first.id)
    const names = (await getPrototypes(env)).map((p) => p.name)
    expect(names).toEqual(['first', 'second', 'quiet new', 'quiet old'])
  })

  it('count open threads and leave out deleted ones', async () => {
    const { id } = await seedProject()
    await seedThread(id)
    await seedThread(id)
    const last = await seedThread(id, { status: 'resolved' })
    await seedThread(id, { deleted: true })
    expect((await getPrototypes(env))[0]).toMatchObject({ open: 2, lastCommentAt: last })
  })

  it('do not take resolving a thread or a deleted comment for a new comment', async () => {
    const { id } = await seedProject()
    const last = await seedThread(id)
    const [thread] = await db(env).select().from(threads).where(eq(threads.projectId, id))
    await db(env)
      .update(threads)
      .set({ status: 'resolved', lastActivityAt: last + 500 })
      .where(eq(threads.id, thread.id))
    const gone = { id: newId(), threadId: thread.id, authorId: 'someone', body: 'oops' }
    await db(env)
      .insert(comments)
      .values({ ...gone, createdAt: last + 100, deletedAt: last + 200 })
    expect((await getPrototypes(env))[0]).toMatchObject({ open: 0, lastCommentAt: last })
  })

  it('are only the ones in the host’s space', async () => {
    await seedProject({ name: 'mine' })
    await seedProject({ name: 'theirs', workspaceId: 'elsewhere' })
    expect((await getPrototypes(env)).map((p) => p.name)).toEqual(['mine'])
  })

  it('are all there when there are more than 100', async () => {
    const made = Array.from({ length: 150 }, () => seedProject({ allowedOrigins: [P] }))
    const [{ id }] = await Promise.all(made)
    await seedThread(id, { pageUrl: `${P}/deep/` })
    const all = await getPrototypes(env)
    expect(all).toHaveLength(150)
    expect(all[0].link).toContain(`${P}/deep/`)
  })
})

describe('the link of a prototype', () => {
  // Pages are given newest first.
  const linkFor = async (address: string | null, pages: string[]) => {
    const project = await seedProject({ allowedOrigins: [P] })
    if (address) await saveAddress(project.id, address)
    for (const pageUrl of [...pages].reverse()) await seedThread(project.id, { pageUrl })
    const [found] = await getPrototypes(env)
    return found.link?.replace(project.reviewCode, 'CODE') ?? null
  }

  it.each([
    ['the saved address', `${P}/a/`, [`${P}/b/`], `${P}/a/?review=CODE`],
    [
      'the newest page when the saved address is no longer allowed',
      'https://gone.example.com/',
      [`${P}/b/`],
      `${P}/b/?review=CODE`,
    ],
    [
      'the newest page that is not local, with its query and route',
      null,
      ['http://localhost:3000/x', `${P}/b/?v=2#/s`],
      `${P}/b/?v=2&review=CODE#/s`,
    ],
    [
      'never a page on an address that is not allowed',
      null,
      ['https://evil.example/', `${P}/b/`],
      `${P}/b/?review=CODE`,
    ],
    ['nothing without a page', null, [], null],
  ] as const)('is %s', async (_, address, pages, expected) => {
    expect(await linkFor(address, [...pages])).toBe(expected)
  })

  // A reviewer's browser sends the page of a comment, so it can hold anything.
  it.each([
    ['a second address after a space', `${P}/? https://evil.example/?x=1`],
    ['a space in the path', `${P}/a b/`],
    ['a control character at the end', `${P}\u0001`],
  ])('is one valid address when a page has %s', async (_, page) => {
    const link = (await linkFor(null, [page])) ?? ''
    expect(link).toMatch(/^https:\/\/p\.example\.com\/[\x21-\x7e]*review=CODE$/)
    expect(new URL(link).href).toBe(link)
  })

  it('does not come from a page that only matches a wildcard', async () => {
    const { id, reviewCode } = await seedProject({ allowedOrigins: ['https://my-*.vercel.app', P] })
    await seedThread(id, { pageUrl: `${P}/b/` })
    await seedThread(id, { pageUrl: 'https://my-evil.vercel.app/' })
    const link = async () => (await getPrototypes(env))[0].link
    expect(await link()).toBe(`${P}/b/?review=${reviewCode}`)
    await saveAddress(id, 'https://my-preview.vercel.app/')
    expect(await link()).toBe(`https://my-preview.vercel.app/?review=${reviewCode}`)
  })

  it('is found behind many local comments', async () => {
    const local = Array.from({ length: 25 }, (_, i) => `http://localhost:3000/${i}`)
    expect(await linkFor(null, [...local, `${P}/b/`])).toBe(`${P}/b/?review=CODE`)
  })

  it('does not come from a deleted thread', async () => {
    const { id } = await seedProject({ allowedOrigins: [P] })
    await seedThread(id, { pageUrl: `${P}/b/`, deleted: true })
    expect((await getPrototypes(env))[0].link).toBeNull()
  })

  it('is its own for two prototypes on one domain', async () => {
    const a = await seedProject({ name: 'a', allowedOrigins: [P] })
    const b = await seedProject({ name: 'b', allowedOrigins: [P] })
    await saveAddress(a.id, `${P}/a/`)
    await saveAddress(b.id, `${P}/b/`)
    const links = Object.fromEntries((await getPrototypes(env)).map((p) => [p.name, p.link]))
    expect(links).toEqual({
      a: `${P}/a/?review=${a.reviewCode}`,
      b: `${P}/b/?review=${b.reviewCode}`,
    })
  })
})

describe('people', () => {
  const invite = (name = 'Ana') =>
    createInvite(env, { name, email: `${name.toLowerCase()}@example.com` })
  const accepted = async (name?: string) => {
    const made = await invite(name)
    await acceptInvite(env, made.code)
    const [row] = await db(env).select().from(invites).where(eq(invites.id, made.invite.id))
    return { inviteId: row.id, space: row.workspaceId ?? '' }
  }

  it('come with their projects and counts, and stay one after a new token', async () => {
    const { inviteId, space } = await accepted()
    const project = await seedProject({ name: 'Shop', workspaceId: space })
    const last = await seedThread(project.id)
    await seedThread(project.id, { deleted: true })
    await seedProject({ name: 'mine' })
    const { code } = await createTokenLink(env, inviteId)
    await acceptInvite(env, code)
    expect(await getPeople(env)).toEqual({
      people: [
        {
          inviteId,
          name: 'Ana',
          email: 'ana@example.com',
          paused: false,
          hasToken: true,
          projects: [{ name: 'Shop', open: 1, lastCommentAt: last }],
        },
      ],
      waiting: [],
    })
  })

  it('can have no projects, and no token until they get a new one', async () => {
    const { inviteId } = await accepted()
    const person = async () => (await getPeople(env)).people[0]
    expect(await person()).toMatchObject({ projects: [], hasToken: true })
    await revokeInvite(env, inviteId)
    expect((await person()).hasToken).toBe(false)
    await acceptInvite(env, (await createTokenLink(env, inviteId)).code)
    expect((await person()).hasToken).toBe(true)
  })

  it('wait only while their link still works', async () => {
    const { inviteId } = await accepted('Ana')
    await createTokenLink(env, inviteId)
    const renewed = await createTokenLink(env, inviteId)
    const bo = await invite('Bo')
    const cancelled = await invite('Cy')
    await revokeInvite(env, cancelled.invite.id)
    const expired = await invite('Di')
    await db(env).update(invites).set({ expiresAt: 1 }).where(eq(invites.id, expired.invite.id))
    const { waiting } = await getPeople(env)
    expect(waiting.map(({ id, tokenLink }) => ({ id, tokenLink }))).toEqual(
      expect.arrayContaining([
        { id: renewed.invite.id, tokenLink: true },
        { id: bo.invite.id, tokenLink: false },
      ]),
    )
    expect(waiting).toHaveLength(2)
  })
})
