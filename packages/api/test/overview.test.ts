import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { projects, threads } from '../src/db/schema'
import { newId } from '../src/lib/ids'
import { getPrototypes } from '../src/services/overview'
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
  const pageUrl = over.pageUrl ?? `${P}/`
  await db(env)
    .insert(threads)
    .values({
      id: newId(),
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
    expect((await getPrototypes(env))[0]).toMatchObject({ open: 2, lastActivityAt: last })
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
