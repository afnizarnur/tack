import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { type APIRequestContext, expect, type Page, test } from '@playwright/test'
import { personColor } from '../src/people'
import { apiClient, commentButton, newProject, openWithReview, type Project, stet } from './helpers'

const dir = process.env.STET_SHOTS_DIR ?? join(import.meta.dirname, '..', 'test-results', 'shots')

async function hoverCard(page: Page) {
  await page.keyboard.press('c')
  const box = await page.locator('[data-testid="card-garden"]').boundingBox()
  if (!box) throw new Error('card has no box')
  await page.mouse.move(box.x + 6, box.y + box.height - 6)
  await expect(stet(page).locator('.label')).toBeVisible()
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme, viewport: { width: 1280, height: 800 } })

    test(`pill and comment mode, ${scheme}`, async ({ page }) => {
      await openWithReview(page, 'basic.html')
      await expect(commentButton(page)).toBeVisible()
      const [pill, hover] = scheme === 'light' ? ['01', '02'] : ['03', '04']
      await page.screenshot({
        animations: 'disabled',
        path: join(dir, `${pill}-pill-${scheme}.png`),
      })
      await hoverCard(page)
      await page.screenshot({
        animations: 'disabled',
        path: join(dir, `${hover}-comment-mode-hover-${scheme}.png`),
      })
    })
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('pill on a phone', async ({ page }) => {
    await openWithReview(page, 'basic.html')
    await expect(commentButton(page)).toBeVisible()
    await page.screenshot({ animations: 'disabled', path: join(dir, '05-pill-phone.png') })
  })
})

const H1 = 'body > main:nth-of-type(1) > h1:nth-of-type(1)'

async function seedThread(
  request: APIRequestContext,
  project: Project,
  deviceId: ReturnType<typeof randomUUID>,
  authorName: string,
  selector: string,
  offsetX: number,
  offsetY: number,
) {
  const res = await apiClient(request, project, deviceId).post('/threads', {
    pageUrl: 'http://localhost:4173/basic.html',
    anchor: { selector, text: '', index: 0, offsetX, offsetY },
    element: { text: '', values: {}, markup: '' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'shots',
    body: 'Seeded for screenshots',
    authorName,
  })
  expect(res.status()).toBe(201)
  return ((await res.json()) as { createdBy: { id: string } }).createdBy.id
}

async function twoPeopleProject(request: APIRequestContext) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const project = await newProject(request)
    const [a, b] = [randomUUID(), randomUUID()]
    const ana = await seedThread(
      request,
      project,
      a,
      'Rodrigo N',
      '[data-testid="card-coffee"]',
      12,
      30,
    )
    const nico = await seedThread(
      request,
      project,
      b,
      'Nico',
      '[data-testid="card-coffee"]',
      15,
      36,
    )
    if (personColor(ana) === personColor(nico)) continue
    await seedThread(request, project, a, 'Rodrigo N', H1, 60, 50)
    await seedThread(request, project, b, 'Nico', '[data-testid="card-books"]', 70, 40)
    return project
  }
  throw new Error('could not seed two people with different colours')
}

async function openComposer(page: Page, body: string) {
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  const box = await page.locator('[data-testid="card-garden"]').boundingBox()
  if (!box) throw new Error('card has no box')
  await page.mouse.click(box.x + 40, box.y + 30)
  await stet(page).getByRole('textbox', { name: 'Comment', exact: true }).fill(body)
}

test.describe('composer and pins', () => {
  test.use({ colorScheme: 'light', viewport: { width: 1280, height: 800 } })

  test('composer, first time', async ({ page }) => {
    await openWithReview(page, 'basic.html')
    await openComposer(page, 'The card padding feels tight next to the heading.')
    await expect(stet(page).getByRole('textbox', { name: 'Your name' })).toHaveValue('')
    await page.screenshot({ animations: 'disabled', path: join(dir, '06-composer-first-time.png') })
  })

  test('composer, name known', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('stet:name', 'Rodrigo N'))
    await openWithReview(page, 'basic.html')
    await openComposer(page, 'Could this say how many seeds come in the kit?')
    await expect(stet(page).getByRole('textbox', { name: 'Your name' })).toHaveCount(0)
    await page.screenshot({ animations: 'disabled', path: join(dir, '07-composer.png') })
  })

  for (const scheme of ['light', 'dark'] as const) {
    test(`pins, ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      const project = await twoPeopleProject(page.request)
      await openWithReview(page, 'basic.html', { project })
      await expect(stet(page).getByRole('button', { name: '2 comments' })).toBeVisible()
      await expect(stet(page).locator('.pin')).toHaveCount(3)
      const file = scheme === 'light' ? '08-pins.png' : '09-pins-dark.png'
      await page.screenshot({ animations: 'disabled', path: join(dir, file) })
    })
  }
})

async function threadProject(request: APIRequestContext) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const project = await newProject(request)
    const [rodrigo, nico] = [randomUUID(), randomUUID()]
    const res = await apiClient(request, project, rodrigo).post('/threads', {
      pageUrl: 'http://localhost:4173/basic.html',
      anchor: {
        selector: '[data-testid="card-garden"]',
        text: '',
        index: 0,
        offsetX: 8,
        offsetY: 30,
      },
      element: { text: '', values: {}, markup: '' },
      viewport: { width: 1280, height: 800 },
      theme: 'light',
      userAgent: 'shots',
      body: 'The card padding feels tight next to the heading. Could it match the coffee card?',
      authorName: 'Rodrigo N',
    })
    expect(res.status()).toBe(201)
    const thread = (await res.json()) as {
      id: string
      createdBy: { id: string }
      comments: { id: string }[]
    }
    const reply = async (device: string, authorName: string, body: string) => {
      const r = await apiClient(request, project, device as typeof rodrigo).post(
        `/threads/${thread.id}/comments`,
        { body, authorName },
      )
      expect(r.status()).toBe(201)
      return (await r.json()) as { author: { id: string } }
    }
    const nicoId = (await reply(nico, 'Nico', 'Agreed. 16px would line it up with the grid.'))
      .author.id
    if (personColor(thread.createdBy.id) === personColor(nicoId)) continue
    await reply(rodrigo, 'Rodrigo N', 'Great, I’ll update the spec.\nSee https://example.com/spec')
    const first = thread.comments[0].id
    for (const [device, name, emoji] of [
      [nico, 'Nico', '👍'],
      [rodrigo, 'Rodrigo N', '👍'],
      [nico, 'Nico', '🎉'],
    ] as const) {
      const r = await apiClient(request, project, device).put(`/comments/${first}/reactions`, {
        emoji,
        authorName: name,
      })
      expect(r.status()).toBe(200)
    }
    return { project, rodrigo }
  }
  throw new Error('could not seed two people with different colours')
}

async function openThread(page: Page, scheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme: scheme })
  const { project, rodrigo } = await threadProject(page.request)
  await page.addInitScript((device) => {
    localStorage.setItem('stet:device', device)
    localStorage.setItem('stet:name', 'Rodrigo N')
  }, rodrigo)
  await openWithReview(page, 'basic.html', { project })
  await stet(page).getByRole('button', { name: 'Comment by Rodrigo N' }).click()
  const card = stet(page).getByRole('dialog', { name: 'Comment thread' })
  await expect(card.locator('article.comment')).toHaveCount(3)
  await card.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  return card
}

test.describe('thread card', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  for (const scheme of ['light', 'dark'] as const) {
    test(`thread card, ${scheme}`, async ({ page }) => {
      await openThread(page, scheme)
      const file = scheme === 'light' ? '10-thread-card.png' : '11-thread-card-dark.png'
      await page.screenshot({ animations: 'disabled', path: join(dir, file) })
    })
  }

  test('reaction picker', async ({ page }) => {
    const card = await openThread(page, 'light')
    const last = card.locator('article.comment').last()
    await last.hover()
    await last.getByRole('button', { name: 'Add reaction' }).click()
    await expect(card.getByRole('toolbar', { name: 'Reactions' })).toBeVisible()
    await page.screenshot({ animations: 'disabled', path: join(dir, '12-reaction-picker.png') })
  })

  test('thread history', async ({ page }) => {
    const card = await openThread(page, 'light')
    await card.getByRole('button', { name: 'History' }).click()
    await expect(card.locator('.history-list li')).toHaveCount(3)
    await card.locator('.thread-scroll').evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await page.screenshot({ animations: 'disabled', path: join(dir, '13-thread-history.png') })
  })

  test('cluster list', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    const project = await twoPeopleProject(page.request)
    await openWithReview(page, 'basic.html', { project })
    await stet(page).getByRole('button', { name: '2 comments' }).click()
    const card = stet(page).getByRole('dialog', { name: 'Comment thread' })
    await expect(card.locator('.thread-row')).toHaveCount(2)
    await expect(card.locator('.row-excerpt').first()).toHaveText('Seeded for screenshots')
    await card.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    await page.screenshot({ animations: 'disabled', path: join(dir, '14-cluster-list.png') })
  })
})

type Seeded = { id: string; lastActivityAt: number; createdBy: { id: string } }

async function listProject(request: APIRequestContext) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const project = await newProject(request)
    const people = {
      rodrigo: { device: randomUUID(), name: 'Rodrigo N' },
      nico: { device: randomUUID(), name: 'Nico' },
      maya: { device: randomUUID(), name: 'Maya Lee' },
    }
    const seed = async (
      who: keyof typeof people,
      selector: string,
      text: string,
      body: string,
      options: {
        pageUrl?: string
        offsetX?: number
        viewport?: { width: number; height: number }
      } = {},
    ) => {
      const res = await apiClient(request, project, people[who].device).post('/threads', {
        pageUrl: options.pageUrl ?? 'http://localhost:4173/basic.html',
        anchor: { selector, text: '', index: 0, offsetX: options.offsetX ?? 12, offsetY: 30 },
        element: { text, values: {}, markup: '' },
        viewport: options.viewport ?? { width: 1280, height: 800 },
        theme: 'light',
        userAgent: 'shots',
        body,
        authorName: people[who].name,
      })
      expect(res.status()).toBe(201)
      return (await res.json()) as Seeded
    }
    const reply = async (who: keyof typeof people, id: string, body: string) => {
      const res = await apiClient(request, project, people[who].device).post(
        `/threads/${id}/comments`,
        { body, authorName: people[who].name },
      )
      expect(res.status()).toBe(201)
      return (await res.json()) as { createdAt: number; author: { id: string } }
    }
    const threads: Seeded[] = []
    threads.push(
      await seed(
        'maya',
        'body > main:nth-of-type(1) > h1:nth-of-type(1)',
        'Ideas for brands',
        'Could the title be warmer?',
        { offsetX: 40 },
      ),
    )
    threads.push(
      await seed(
        'rodrigo',
        '[data-testid="card-books"]',
        'Book swap Trade the ones you have read.',
        'Needs a date for the first swap.',
        { viewport: { width: 390, height: 844 } },
      ),
    )
    threads.push(
      await seed(
        'nico',
        '[data-testid="card-old"]',
        'Gift cards Send one to a friend.',
        'This card was dropped, right?',
      ),
    )
    threads.push(
      await seed(
        'maya',
        '[data-testid="plan"]',
        'Starter plan, five dollars a month.',
        'Price reads small.',
        { pageUrl: 'http://localhost:4173/other.html?option=b' },
      ),
    )
    const garden = await seed(
      'nico',
      '[data-testid="card-garden"]',
      'Garden kit Seeds and soil for a balcony.',
      'The card padding feels tight next to the heading.',
    )
    const coffee = await seed(
      'rodrigo',
      '[data-testid="card-coffee"]',
      'Coffee club Monthly beans from small roasters.',
      'Swap the order of these two cards?',
      { viewport: { width: 820, height: 1180 } },
    )
    const ids = [garden.createdBy.id, coffee.createdBy.id, threads[0].createdBy.id]
    if (new Set(ids.map(personColor)).size < 3) continue
    await reply('maya', garden.id, 'Agreed, 16px would line it up.')
    const late = await reply('nico', garden.id, 'Updated in the next build.')
    await reply('nico', coffee.id, 'Fine by me.')
    const seen: Record<string, number> = {}
    for (const t of threads) seen[t.id] = t.lastActivityAt
    seen[coffee.id] = Date.now() + 60_000
    seen[garden.id] = late.createdAt - 1
    return {
      project,
      people,
      threads,
      garden,
      coffee,
      seen,
      resolve: async (id: string) => {
        const res = await apiClient(request, project, people.nico.device).post(
          `/threads/${id}/resolve`,
          {},
        )
        expect(res.status()).toBe(200)
      },
    }
  }
  throw new Error('could not seed three people with different colours')
}

async function openListAs(page: Page, setup: Awaited<ReturnType<typeof listProject>>) {
  await page.addInitScript(
    ({ device, key, seen }) => {
      localStorage.setItem('stet:device', device)
      localStorage.setItem('stet:name', 'Rodrigo N')
      localStorage.setItem(`stet:seen:${key}`, JSON.stringify(seen))
    },
    { device: setup.people.rodrigo.device, key: setup.project.key, seen: setup.seen },
  )
  await openWithReview(page, 'basic.html', { project: setup.project })
  await stet(page)
    .getByRole('button', { name: /^Comments, \d+ open$/ })
    .click()
  const list = stet(page).getByRole('dialog', { name: 'Comments' })
  await expect(list).toBeVisible()
  await list.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  return list
}

test.describe('comments list', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  for (const scheme of ['light', 'dark'] as const) {
    test(`comments list, ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      const setup = await listProject(page.request)
      const list = await openListAs(page, setup)
      await expect(list.locator('.list-row')).toHaveCount(6)
      await expect(list.locator('.dot')).toHaveCount(1)
      await expect(list.getByRole('heading', { name: 'Not on screen' })).toBeVisible()
      await expect(list.getByRole('heading', { name: 'Other pages' })).toBeVisible()
      const file = scheme === 'light' ? '15-list.png' : '16-list-dark.png'
      await page.screenshot({ animations: 'disabled', path: join(dir, file) })
    })
  }

  test('comments list, resolved', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    const setup = await listProject(page.request)
    await setup.resolve(setup.threads[0].id)
    await setup.resolve(setup.threads[1].id)
    const list = await openListAs(page, setup)
    await list.getByRole('radio', { name: 'Resolved' }).click()
    await expect(list.locator('.list-row')).toHaveCount(2)
    await expect(stet(page).locator('.pin.resolved')).toHaveCount(2)
    await page.screenshot({ animations: 'disabled', path: join(dir, '17-list-resolved.png') })
  })

  test('comments list with a thread open', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    const setup = await listProject(page.request)
    const list = await openListAs(page, setup)
    await list.getByRole('button', { name: /^Nico, .*Garden kit/ }).click()
    const card = stet(page).getByRole('dialog', { name: 'Comment thread' })
    await expect(card.locator('article.comment')).toHaveCount(3)
    await card.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    await page.mouse.move(640, 790)
    await page.screenshot({ animations: 'disabled', path: join(dir, '18-list-with-thread.png') })
  })
})

test.describe('comments list on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('comments list, phone', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    const setup = await listProject(page.request)
    const list = await openListAs(page, setup)
    await expect(list.locator('.list-row')).toHaveCount(6)
    await page.screenshot({ animations: 'disabled', path: join(dir, '19-list-phone.png') })
  })
})
