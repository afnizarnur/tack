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
