import { join } from 'node:path'
import { type APIRequestContext, expect, type Locator, type Page, test } from '@playwright/test'
import { personColor } from '../src/people'
import {
  apiClient,
  commentButton,
  newProject,
  OWNER,
  openWithReview,
  type Project,
  type Reviewer,
  reviewer,
  tack,
} from './helpers'

const dir = process.env.TACK_SHOTS_DIR ?? join(import.meta.dirname, '..', 'test-results', 'shots')
const AGENT = 'Claude, for Rodrigo N'
const PAGE = 'http://localhost:4173/basic.html'
const H1 = 'body > main:nth-of-type(1) > h1:nth-of-type(1)'
const DESKTOP = { width: 1440, height: 900 }
const SCHEMES = ['light', 'dark'] as const

type Scheme = (typeof SCHEMES)[number]
type Who = Reviewer
type Seeded = {
  id: string
  lastActivityAt: number
  createdBy: { id: string }
  comments: { id: string }[]
}

const shot = (page: Page, name: string, scheme: Scheme) =>
  page.screenshot({ animations: 'disabled', path: join(dir, `${name}-${scheme}.png`) })

async function settle(locator: Locator) {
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

async function servePhotos(page: Page) {
  await page.route('https://lh3.googleusercontent.com/**', (route) => {
    const name = decodeURIComponent(route.request().url().split('/a/')[1])
    const [back, hair, skin, shirt] = PHOTOS[name]
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><path fill="${back}" d="M0 0h96v96H0z"/><path fill="${shirt}" d="M10 96c0-22 16-32 38-32s38 10 38 32z"/><path fill="${skin}" d="M39 54h18v16a9 9 0 0 1-18 0z"/><circle cx="48" cy="40" r="19" fill="${skin}"/><path fill="${hair}" d="M27 40c-2-18 8-27 21-27s24 8 21 27c-3-9-9-13-21-13s-18 4-21 13z"/></svg>`,
    })
  })
}

async function viewAs(page: Page, scheme: Scheme, who: Who | null, project: Project) {
  await page.emulateMedia({ colorScheme: scheme })
  await markAgent(page)
  await servePhotos(page)
  await openWithReview(page, 'basic.html', { project, as: who })
  await expect(commentButton(page)).toBeVisible()
}

function seeder(request: APIRequestContext, project: Project) {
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

function people() {
  return {
    rodrigo: { ...reviewer('Rodrigo N'), picture: photoUrl('Rodrigo N') },
    nico: { ...reviewer('Nico'), picture: photoUrl('Nico') },
    maya: reviewer('Maya Lee'),
    agent: reviewer(AGENT),
  }
}

const distinct = (ids: string[]) => new Set(ids.map(personColor)).size === ids.length

async function pinsProject(request: APIRequestContext) {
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

async function threadProject(request: APIRequestContext) {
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

async function listProject(request: APIRequestContext) {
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

async function openList(
  page: Page,
  scheme: Scheme,
  setup: Awaited<ReturnType<typeof listProject>>,
) {
  await page.addInitScript(
    ({ key, seen }) => localStorage.setItem(`tack:seen:${key}`, JSON.stringify(seen)),
    { key: setup.project.key, seen: setup.seen },
  )
  await viewAs(page, scheme, setup.who.rodrigo, setup.project)
  await tack(page)
    .getByRole('button', { name: /^Comments, \d+ open/ })
    .click()
  const list = tack(page).getByRole('dialog', { name: 'Comments' })
  await expect(list).toBeVisible()
  await settle(list)
  return list
}

async function openThread(page: Page, scheme: Scheme) {
  const setup = await threadProject(page.request)
  await viewAs(page, scheme, setup.who.rodrigo, setup.project)
  await tack(page).getByRole('button', { name: 'Comment by Nico' }).click()
  const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
  await expect(card.locator('article.comment')).toHaveCount(3)
  await settle(card)
  return card
}

for (const scheme of SCHEMES) {
  test.describe(scheme, () => {
    test.use({ viewport: DESKTOP, deviceScaleFactor: 2 })

    test(`toolbar and comment mode, ${scheme}`, async ({ page }) => {
      const setup = await pinsProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await page.mouse.move(1, 1)
      await shot(page, '01-toolbar', scheme)
      await page.keyboard.press('c')
      const box = await page.locator('[data-testid="card-garden"] h2').boundingBox()
      if (!box) throw new Error('heading has no box')
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await expect(tack(page).locator('.label')).toBeVisible()
      await shot(page, '02-comment-mode', scheme)
    })

    test(`pins, ${scheme}`, async ({ page }) => {
      const setup = await pinsProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await expect(tack(page).getByRole('button', { name: '2 comments' })).toBeVisible()
      await tack(page)
        .getByRole('button', { name: /^Comments, \d+ open/ })
        .click()
      const list = tack(page).getByRole('dialog', { name: 'Comments' })
      await list.getByRole('radio', { name: 'Resolved' }).click()
      await expect(tack(page).locator('.pin.resolved')).toHaveCount(1)
      await expect(tack(page).locator('.avatar.agent')).toHaveCount(1)
      await page.mouse.move(1, 1)
      await shot(page, '03-pins', scheme)
    })

    test(`faded and open pins, ${scheme}`, async ({ page }) => {
      const setup = await pinsProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await page.waitForTimeout(2500)
      await page.locator('[data-testid="card-coffee"]').evaluate((el) => {
        const gap = document.createElement('li')
        gap.style.height = `${(el as HTMLElement).offsetHeight}px`
        el.replaceWith(gap)
      })
      await expect(tack(page).locator('.pin.faded').first()).toBeVisible()
      await tack(page)
        .getByRole('button', { name: /^Comment by Rodrigo/ })
        .first()
        .click()
      const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
      await expect(card.locator('article.comment').first()).toBeVisible()
      await card.getByRole('button', { name: 'More' }).click()
      await settle(card)
      await shot(page, '16-open-and-faded-pins', scheme)
    })

    test(`composer, signed out, ${scheme}`, async ({ page }) => {
      const project = await newProject(page.request)
      await viewAs(page, scheme, null, project)
      await page.keyboard.press('c')
      const box = await page.locator('[data-testid="card-garden"]').boundingBox()
      if (!box) throw new Error('card has no box')
      await page.mouse.click(box.x + 40, box.y + 30)
      await tack(page)
        .getByRole('textbox', { name: 'Comment', exact: true })
        .fill('Should this say “Garden starter kit”? “Garden kit” sounds like tools only.')
      await expect(tack(page).getByRole('button', { name: 'Continue with Google' })).toBeVisible()
      await settle(tack(page).getByRole('dialog', { name: 'New comment' }))
      await shot(page, '04-composer-signed-out', scheme)
    })

    test(`composer, signed in, ${scheme}`, async ({ page }) => {
      const project = await newProject(page.request)
      await viewAs(page, scheme, people().rodrigo, project)
      await page.keyboard.press('c')
      const box = await page.locator('[data-testid="card-garden"]').boundingBox()
      if (!box) throw new Error('card has no box')
      await page.mouse.click(box.x + 40, box.y + 30)
      const composer = tack(page).getByRole('dialog', { name: 'New comment' })
      await composer
        .getByRole('textbox', { name: 'Comment', exact: true })
        .fill('Should this say “Garden starter kit”? “Garden kit” sounds like tools only.')
      await settle(composer)
      await shot(page, '17-composer-signed-in', scheme)
    })

    test(`thread, signed out, ${scheme}`, async ({ page }) => {
      const setup = await threadProject(page.request)
      await viewAs(page, scheme, null, setup.project)
      await tack(page)
        .getByRole('button', { name: /^Comment by Nico/ })
        .click()
      const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
      await expect(card.locator('article.comment')).toHaveCount(3)
      await card.getByRole('button', { name: 'Resolve' }).click()
      await expect(card.getByText('Sign in to resolve this.')).toBeVisible()
      await settle(card)
      await shot(page, '18-thread-signed-out', scheme)
    })

    test(`list, signed out, ${scheme}`, async ({ page }) => {
      const setup = await listProject(page.request)
      await viewAs(page, scheme, null, setup.project)
      await tack(page)
        .getByRole('button', { name: /^Comments, \d+ open/ })
        .click()
      const list = tack(page).getByRole('dialog', { name: 'Comments' })
      await expect(list.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
      await settle(list)
      await shot(page, '19-list-signed-out', scheme)
    })

    test(`owner tools, ${scheme}`, async ({ page }) => {
      const setup = await listProject(page.request)
      const owner = apiClient(page.request, setup.project, OWNER)
      const { threads } = await (await owner.get('/threads')).json()
      const maya = threads.find(
        (t: { createdBy: { name: string } }) => t.createdBy.name === 'Maya Lee',
      )
      expect((await owner.post('/blocks', { authorId: maya.createdBy.id })).status()).toBe(204)
      await viewAs(page, scheme, OWNER, setup.project)
      await tack(page)
        .getByRole('button', { name: /^Comments, \d+ open/ })
        .click()
      const list = tack(page).getByRole('dialog', { name: 'Comments' })
      await expect(list.locator('.blocked-row').first()).toBeVisible()
      await list.getByRole('button', { name: /^Nico, .*card padding/ }).click()
      const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
      await expect(card.locator('article.comment')).toHaveCount(3)
      await card.locator('article.comment').first().hover()
      await card.getByRole('button', { name: 'Block Nico' }).first().click()
      await expect(card.locator('.confirm')).toContainText('They can still read.')
      await card.locator('article.comment').nth(1).hover()
      await settle(card)
      await shot(page, '20-owner-tools', scheme)
    })

    test(`thread, ${scheme}`, async ({ page }) => {
      const card = await openThread(page, scheme)
      const rows = card.locator('article.comment')
      await rows.nth(2).hover()
      await rows.nth(2).getByRole('button', { name: 'Add reaction' }).click()
      await expect(card.getByRole('toolbar', { name: 'Reactions' })).toBeVisible()
      await card.locator('.thread-scroll').evaluate((el) => {
        el.scrollTop = 0
      })
      await rows.nth(1).hover()
      await expect(rows.nth(1).locator('.comment-tools')).toHaveCSS('opacity', '1')
      await shot(page, '05-thread', scheme)
    })

    test(`comments list, ${scheme}`, async ({ page }) => {
      const list = await openList(page, scheme, await listProject(page.request))
      await expect(list.locator('.list-row')).toHaveCount(7)
      await expect(list.locator('.dot')).toHaveCount(1)
      await expect(list.getByRole('heading', { name: 'Not on screen' })).toBeVisible()
      await expect(list.getByRole('heading', { name: 'Other pages' })).toBeVisible()
      await page.mouse.move(1, 1)
      await shot(page, '07-list', scheme)
    })

    test(`comments list with a thread, ${scheme}`, async ({ page }) => {
      const list = await openList(page, scheme, await listProject(page.request))
      await list.getByRole('button', { name: /^Nico, .*card padding/ }).click()
      const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
      await expect(card.locator('article.comment')).toHaveCount(3)
      await settle(card)
      await page.mouse.move(1, 1)
      await shot(page, '08-list-with-thread', scheme)
    })
  })

  test.describe(`phone, ${scheme}`, () => {
    test.use({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    })

    test(`comments sheet, ${scheme}`, async ({ page }) => {
      const list = await openList(page, scheme, await listProject(page.request))
      await expect(list.locator('.list-row')).toHaveCount(7)
      await shot(page, '09-list-phone', scheme)
    })

    test(`phone toolbar, ${scheme}`, async ({ page }) => {
      const setup = await pinsProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await expect(tack(page).getByRole('button', { name: 'Comment by Nico' })).toBeVisible()
      await shot(page, '10-phone-toolbar', scheme)
    })

    test(`phone comment mode, element selected, ${scheme}`, async ({ page }) => {
      const setup = await pinsProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await commentButton(page).tap()
      const box = await page.locator('[data-testid="card-books"] h2').boundingBox()
      if (!box) throw new Error('heading has no box')
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      const composer = tack(page).getByRole('dialog', { name: 'New comment' })
      await expect(composer).toBeVisible()
      await composer
        .getByRole('textbox', { name: 'Comment', exact: true })
        .fill('Add the date of the first swap here.')
      await settle(composer)
      await shot(page, '11-phone-comment-mode-selected', scheme)
    })

    test(`phone thread sheet, ${scheme}`, async ({ page }) => {
      const setup = await threadProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await tack(page).getByRole('button', { name: 'Comment by Nico' }).tap()
      const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
      await expect(card.locator('article.comment')).toHaveCount(3)
      await settle(card)
      await shot(page, '12-phone-thread-sheet', scheme)
    })

    test(`phone list sheet, ${scheme}`, async ({ page }) => {
      const setup = await listProject(page.request)
      await page.addInitScript(
        ({ key, seen }) => localStorage.setItem(`tack:seen:${key}`, JSON.stringify(seen)),
        { key: setup.project.key, seen: setup.seen },
      )
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await tack(page)
        .getByRole('button', { name: /^Comments, \d+ open/ })
        .tap()
      const list = tack(page).getByRole('dialog', { name: 'Comments' })
      await expect(list.locator('.list-row')).toHaveCount(7)
      await settle(list)
      await shot(page, '13-phone-list-sheet', scheme)
    })
  })

  test.describe(`desktop extras, ${scheme}`, () => {
    test.use({ viewport: DESKTOP, deviceScaleFactor: 2 })

    test(`commenting in a native dialog, ${scheme}`, async ({ page }) => {
      const project = await newProject(page.request)
      const who = people()
      await page.emulateMedia({ colorScheme: scheme })
      await servePhotos(page)
      await openWithReview(page, 'dialogs.html', { project, as: who.rodrigo })
      await expect(commentButton(page)).toBeVisible()
      await page.locator('#open-native').click()
      await expect(page.locator('#native')).toBeVisible()
      await page.keyboard.press('c')
      const box = await page.locator('#native-text').boundingBox()
      if (!box) throw new Error('text has no box')
      await page.mouse.click(box.x + 40, box.y + box.height / 2)
      const composer = tack(page).getByRole('dialog', { name: 'New comment' })
      await composer
        .getByRole('textbox', { name: 'Comment', exact: true })
        .fill('Which emails? Say “new ventures and results”.')
      await settle(composer)
      await shot(page, '14-dialog-native', scheme)
    })

    test(`card with close, ${scheme}`, async ({ page }) => {
      const card = await openThread(page, scheme)
      await page.mouse.move(1, 1)
      await expect(card.getByRole('button', { name: 'Close' })).toBeVisible()
      await shot(page, '15-card-with-close', scheme)
    })
  })
}
