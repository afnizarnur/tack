import { type APIRequestContext, expect, type Locator, type Page } from '@playwright/test'
import { personColor } from '../src/people'
import {
  apiClient,
  commentButton,
  newProject,
  openWithReview,
  type Project,
  type Reviewer,
  reviewer,
  type ThemeAttrs,
  tack,
} from './helpers'

const AGENT = 'Claude, for Rodrigo N'
export const PAGE = 'http://localhost:4173/basic.html'
export const H1 = 'body > main:nth-of-type(1) > h1:nth-of-type(1)'
export const DESKTOP = { width: 1440, height: 900 }
export const SCHEMES = ['light', 'dark'] as const

export type Scheme = (typeof SCHEMES)[number]
type Who = Reviewer
type Seeded = {
  id: string
  lastActivityAt: number
  createdBy: { id: string }
  comments: { id: string }[]
}

export async function settle(locator: Locator) {
  await locator.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
}

async function markAgent(page: Page) {
  await page.route('**/v1/threads**', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    const json = await response.json()
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(visit)
      else if (value && typeof value === 'object') {
        const record = value as Record<string, unknown>
        if (record.name === AGENT && 'isAgent' in record) record.isAgent = true
        Object.values(record).forEach(visit)
      }
    }
    visit(json)
    await route.fulfill({ response, json })
  })
}

const PHOTOS: Record<string, [back: string, hair: string, skin: string, shirt: string]> = {
  'Rodrigo N': ['#c9d8cf', '#3b2a20', '#d9a583', '#2f4a3f'],
  Nico: ['#e7d3bd', '#1f1b1a', '#c98f6b', '#a8432f'],
}

const photoUrl = (name: string) => `https://lh3.googleusercontent.com/a/${encodeURIComponent(name)}`

export async function servePhotos(page: Page) {
  await page.route('https://lh3.googleusercontent.com/**', (route) => {
    const name = decodeURIComponent(route.request().url().split('/a/')[1])
    const [back, hair, skin, shirt] = PHOTOS[name]
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><path fill="${back}" d="M0 0h96v96H0z"/><path fill="${shirt}" d="M10 96c0-22 16-32 38-32s38 10 38 32z"/><path fill="${skin}" d="M39 54h18v16a9 9 0 0 1-18 0z"/><circle cx="48" cy="40" r="19" fill="${skin}"/><path fill="${hair}" d="M27 40c-2-18 8-27 21-27s24 8 21 27c-3-9-9-13-21-13s-18 4-21 13z"/></svg>`,
    })
  })
}

export async function viewAs(
  page: Page,
  scheme: Scheme,
  who: Who | null,
  project: Project,
  attrs?: ThemeAttrs,
) {
  await page.emulateMedia({ colorScheme: scheme })
  await markAgent(page)
  await servePhotos(page)
  await openWithReview(page, 'basic.html', { project, as: who, attrs })
  await expect(commentButton(page)).toBeVisible()
}

export function seeder(request: APIRequestContext, project: Project) {
  return {
    thread: async (
      who: Who,
      selector: string,
      text: string,
      body: string,
      options: { offsetX?: number; offsetY?: number; pageUrl?: string; viewport?: object } = {},
    ) => {
      const res = await apiClient(request, project, who).post('/threads', {
        pageUrl: options.pageUrl ?? PAGE,
        anchor: {
          selector,
          text: '',
          index: 0,
          offsetX: options.offsetX ?? 12,
          offsetY: options.offsetY ?? 30,
        },
        element: { text, values: {}, markup: '' },
        viewport: options.viewport ?? { width: 1440, height: 900 },
        theme: 'light',
        userAgent: 'shots',
        body,
      })
      expect(res.status()).toBe(201)
      return (await res.json()) as Seeded
    },
    reply: async (who: Who, id: string, body: string) => {
      const res = await apiClient(request, project, who).post(`/threads/${id}/comments`, {
        body,
      })
      expect(res.status()).toBe(201)
      return (await res.json()) as { id: string; createdAt: number; author: { id: string } }
    },
    react: async (who: Who, commentId: string, emoji: string) => {
      const res = await apiClient(request, project, who).put(`/comments/${commentId}/reactions`, {
        emoji,
      })
      expect(res.status()).toBe(200)
    },
    resolve: async (who: Who, id: string) => {
      const res = await apiClient(request, project, who).post(`/threads/${id}/resolve`, {})
      expect(res.status()).toBe(200)
    },
  }
}

export function people() {
  return {
    rodrigo: { ...reviewer('Rodrigo N'), picture: photoUrl('Rodrigo N') },
    nico: { ...reviewer('Nico'), picture: photoUrl('Nico') },
    maya: reviewer('Maya Lee'),
    agent: reviewer(AGENT),
  }
}

const distinct = (ids: string[]) => new Set(ids.map(personColor)).size === ids.length

export async function pinsProject(request: APIRequestContext) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const project = await newProject(request)
    const who = people()
    const seed = seeder(request, project)
    const r = await seed.thread(who.rodrigo, H1, 'Ideas for brands', 'Could the title be warmer?', {
      offsetX: 70,
      offsetY: 40,
    })
    const n = await seed.thread(
      who.nico,
      '[data-testid="card-books"]',
      'Book swap',
      'Needs a date.',
      { offsetX: 80, offsetY: 30 },
    )
    const m = await seed.thread(
      who.maya,
      '[data-testid="card-garden"]',
      'Garden kit',
      'Padding feels tight.',
      { offsetX: 10, offsetY: 28 },
    )
    if (!distinct([r.createdBy.id, n.createdBy.id, m.createdBy.id])) continue
    await seed.thread(who.rodrigo, '[data-testid="card-coffee"]', 'Coffee club', 'Swap these?', {
      offsetX: 12,
      offsetY: 30,
    })
    await seed.thread(who.nico, '[data-testid="card-coffee"]', 'Coffee club', 'Agreed.', {
      offsetX: 15,
      offsetY: 36,
    })
    await seed.thread(who.agent, '#counter-button', 'Add one', 'The button needs a label.', {
      offsetX: 90,
      offsetY: 20,
    })
    const done = await seed.thread(who.maya, '[data-testid="card-private"]', 'Account', 'Fixed.', {
      offsetX: 85,
      offsetY: 30,
    })
    await seed.resolve(who.maya, done.id)
    return { project, who }
  }
  throw new Error('could not seed three people with different colours')
}

export async function threadProject(request: APIRequestContext) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const project = await newProject(request)
    const who = people()
    const seed = seeder(request, project)
    const thread = await seed.thread(
      who.nico,
      '[data-testid="card-garden"]',
      'Garden kit',
      'This card feels tighter than the others. Is the padding smaller here?',
      { offsetX: 8, offsetY: 30 },
    )
    const own = await seed.reply(
      who.rodrigo,
      thread.id,
      'Yes, it’s 12 here and 16 on the other three. I’ll match it.',
    )
    if (!distinct([thread.createdBy.id, own.author.id])) continue
    await seed.reply(
      who.agent,
      thread.id,
      'I compared the four cards. The other three use 16 px inside padding, so this one looks cramped. Notes: https://example.com/garden-copy',
    )
    const first = thread.comments[0].id
    await seed.react(who.rodrigo, first, '👍')
    await seed.react(who.maya, first, '👍')
    await seed.react(who.nico, first, '👀')
    return { project, who }
  }
  throw new Error('could not seed two people with different colours')
}

export async function listProject(request: APIRequestContext) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const project = await newProject(request)
    const who = people()
    const seed = seeder(request, project)
    const threads: Seeded[] = []
    threads.push(
      await seed.thread(who.maya, H1, 'Ideas for brands', 'Could the title be warmer?', {
        offsetX: 40,
      }),
    )
    threads.push(
      await seed.thread(
        who.rodrigo,
        '[data-testid="card-books"]',
        'Book swap Trade the ones you have read.',
        'Needs a date for the first swap.',
        { viewport: { width: 390, height: 844 } },
      ),
    )
    threads.push(
      await seed.thread(
        who.nico,
        '[data-testid="card-old"]',
        'Gift cards Send one to a friend.',
        'This card was dropped, right?',
      ),
    )
    threads.push(
      await seed.thread(
        who.agent,
        '[data-testid="card-gone"]',
        'Free delivery over $40, ends Sunday',
        'The banner is gone from this build.',
      ),
    )
    threads.push(
      await seed.thread(
        who.maya,
        '[data-testid="plan"]',
        'Starter plan, five dollars a month.',
        'Price reads small.',
        { pageUrl: 'http://localhost:4173/other.html?option=b' },
      ),
    )
    const garden = await seed.thread(
      who.nico,
      '[data-testid="card-garden"]',
      'Garden kit Seeds and soil for a balcony.',
      'The card padding feels tight next to the heading.',
    )
    const coffee = await seed.thread(
      who.rodrigo,
      '[data-testid="card-coffee"]',
      'Coffee club Monthly beans from small roasters.',
      'Swap the order of these two cards?',
      { viewport: { width: 820, height: 1180 } },
    )
    const ids = [garden.createdBy.id, coffee.createdBy.id, threads[0].createdBy.id]
    if (!distinct(ids)) continue
    await seed.reply(who.maya, garden.id, 'Agreed, 16px would line it up.')
    const late = await seed.reply(who.nico, garden.id, 'Updated in the next build.')
    await seed.reply(who.nico, coffee.id, 'Fine by me.')
    const seen: Record<string, number> = {}
    for (const t of threads) seen[t.id] = t.lastActivityAt
    seen[coffee.id] = Date.now() + 60_000
    seen[garden.id] = late.createdAt - 1
    return { project, who, seen }
  }
  throw new Error('could not seed three people with different colours')
}

export async function openList(
  page: Page,
  scheme: Scheme,
  setup: Awaited<ReturnType<typeof listProject>>,
  attrs?: ThemeAttrs,
) {
  await page.addInitScript(
    ({ key, seen }) => localStorage.setItem(`tack:seen:${key}`, JSON.stringify(seen)),
    { key: setup.project.key, seen: setup.seen },
  )
  await viewAs(page, scheme, setup.who.rodrigo, setup.project, attrs)
  await tack(page)
    .getByRole('button', { name: /^Comments, \d+ open/ })
    .click()
  const list = tack(page).getByRole('dialog', { name: 'Comments' })
  await expect(list).toBeVisible()
  await settle(list)
  return list
}

export async function openThread(page: Page, scheme: Scheme, attrs?: ThemeAttrs) {
  const setup = await threadProject(page.request)
  await viewAs(page, scheme, setup.who.rodrigo, setup.project, attrs)
  await tack(page).getByRole('button', { name: 'Comment by Nico' }).click()
  const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
  await expect(card.locator('article.comment')).toHaveCount(3)
  await settle(card)
  return card
}
