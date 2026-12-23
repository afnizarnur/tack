import { randomUUID } from 'node:crypto'
import { type APIRequestContext, expect, type Locator, type Page, test } from '@playwright/test'
import { personColor } from '../src/people'
import {
  apiClient,
  commentButton,
  FIXTURES,
  openAsSecondPerson,
  openWithReview,
  type Project,
  tack,
} from './helpers'

const composer = (page: Page) => tack(page).getByRole('dialog', { name: 'New comment' })
const threadCard = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const nameField = (page: Page) => tack(page).getByRole('textbox', { name: 'Your name' })
const bodyField = (page: Page) => tack(page).getByRole('textbox', { name: 'Comment', exact: true })
const postButton = (page: Page) => tack(page).getByRole('button', { name: 'Post' })
const pinBy = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: `Comment by ${name}` })
const pins = (page: Page) => tack(page).locator('.pin')

const H1 = 'body > main:nth-of-type(1) > h1:nth-of-type(1)'

type Box = { x: number; y: number; width: number; height: number }

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('element has no box')
  return box
}

async function ready(page: Page) {
  await expect(commentButton(page)).toBeVisible()
}

async function pickAt(page: Page, x: number, y: number) {
  await page.keyboard.press('c')
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.click(x, y)
  await expect(composer(page)).toBeVisible()
}

async function pick(page: Page, selector: string) {
  const box = await boxOf(page.locator(selector).first())
  await pickAt(page, box.x + box.width / 2, box.y + box.height / 2)
}

async function post(page: Page, body: string, name?: string) {
  if (name) await nameField(page).fill(name)
  await bodyField(page).fill(body)
  const response = page.waitForResponse(
    (r) => r.url() === 'http://localhost:8787/v1/threads' && r.request().method() === 'POST',
  )
  await postButton(page).click()
  const res = await response
  expect(res.status()).toBe(201)
  await expect(composer(page)).toHaveCount(0)
  return (await res.json()) as { id: string; createdBy: { id: string; name: string } }
}

function rgb(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

const faceColor = (pin: Locator) =>
  pin.locator('.avatar').evaluate((el) => getComputedStyle(el).backgroundColor)

function createThread(
  request: APIRequestContext,
  project: Project,
  options: {
    path?: string
    selector: string
    text?: string
    offsetX?: number
    offsetY?: number
    authorName: string
    body?: string
  },
) {
  return apiClient(request, project, randomUUID()).post('/threads', {
    pageUrl: `${FIXTURES}${options.path ?? '/pins.html'}`,
    anchor: {
      selector: options.selector,
      text: options.text ?? '',
      index: 0,
      offsetX: options.offsetX ?? 50,
      offsetY: options.offsetY ?? 50,
    },
    element: { text: options.text ?? '', values: {}, markup: '' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'e2e',
    body: options.body ?? 'From the API',
    authorName: options.authorName,
  })
}

async function created(response: Promise<{ status(): number; json(): Promise<unknown> }>) {
  const res = await response
  expect(res.status()).toBe(201)
  return (await res.json()) as { id: string; createdBy: { id: string } }
}

test('pin a comment and find it again after reload', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  const card = await boxOf(page.locator('[data-testid=card-garden]'))
  await pickAt(page, card.x + 20, card.y + 30)
  await expect(nameField(page)).toBeVisible()
  await post(page, 'Too tight', 'Rodrigo')
  const pin = pinBy(page, 'Rodrigo')
  await expect(pin).toBeVisible()
  await expect(pin).toHaveText('R')
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
  await page.reload()
  await expect(pin).toBeVisible()
  const p = await boxOf(pin)
  expect(p.width).toBe(32)
  expect(Math.abs(p.x - (card.x + 20))).toBeLessThanOrEqual(1)
  expect(Math.abs(p.y + p.height - (card.y + 30))).toBeLessThanOrEqual(1)
})

test('the pin follows its element on scroll and reflow', async ({ page }) => {
  const project = await openWithReview(page, 'basic.html')
  await created(
    createThread(page.request, project, {
      path: '/basic.html',
      selector: '[data-testid="card-garden"]',
      text: 'Garden kit Seeds and soil for a balcony.',
      offsetX: 20,
      offsetY: 80,
      authorName: 'Nico',
    }),
  )
  await page.reload()
  const pin = pinBy(page, 'Nico')
  await expect(pin).toBeVisible()
  const card = page.locator('[data-testid=card-garden]')
  const before = { pin: await boxOf(pin), card: await boxOf(card) }
  await page.evaluate(() => scrollTo(0, 300))
  await expect
    .poll(async () => {
      const [p, c] = [await boxOf(pin), await boxOf(card)]
      return Math.abs(p.y - before.pin.y - (c.y - before.card.y))
    })
    .toBeLessThanOrEqual(1)
  expect((await boxOf(card)).y).toBeLessThan(before.card.y - 200)

  await page.setViewportSize({ width: 500, height: 800 })
  await expect
    .poll(async () => {
      const [p, c] = [await boxOf(pin), await boxOf(card)]
      const x = c.x + c.width * 0.2
      const y = c.y + c.height * 0.8
      return Math.max(Math.abs(p.x - x), Math.abs(p.y + p.height - y))
    })
    .toBeLessThanOrEqual(1)
  const [p, c] = [await boxOf(pin), await boxOf(card)]
  expect(p.x).toBeGreaterThanOrEqual(c.x)
  expect(p.x).toBeLessThanOrEqual(c.x + c.width)
})

test('the pin rides along with an element moved by a CSS transition', async ({ page }) => {
  const project = await openWithReview(page, 'motion.html')
  await created(
    createThread(page.request, project, {
      path: '/motion.html',
      selector: '[data-testid="slider"]',
      offsetX: 25,
      offsetY: 50,
      authorName: 'Nico',
    }),
  )
  await page.reload()
  const pin = pinBy(page, 'Nico')
  await expect(pin).toBeVisible()
  const slider = page.locator('[data-testid=slider]')
  const before = await boxOf(slider)
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const panel = document.getElementById('panel') as HTMLElement
        panel.addEventListener('transitionend', () => resolve(), { once: true })
        panel.classList.add('moved')
      }),
  )
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  const [p, c] = [await boxOf(pin), await boxOf(slider)]
  expect(Math.round(c.x - before.x)).toBe(200)
  expect(Math.abs(p.x - (c.x + c.width * 0.25))).toBeLessThanOrEqual(1)
  expect(Math.abs(p.y + p.height - (c.y + c.height * 0.5))).toBeLessThanOrEqual(1)
})

async function sweepTiles(page: Page, ms: number) {
  const tiles = page.locator('.tile')
  const boxes = []
  for (let i = 0; i < (await tiles.count()); i++) boxes.push(await boxOf(tiles.nth(i)))
  const end = Date.now() + ms
  for (let i = 0; Date.now() < end; i++) {
    const box = boxes[i % boxes.length]
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
    await page.waitForTimeout(60)
  }
}

const widgetFrames = (page: Page) =>
  page.evaluate(() => (window as unknown as { __tackFrames: number }).__tackFrames)

test('page motion that moves no pin stays within the follow budget and stops', async ({ page }) => {
  const project = await openWithReview(page, 'busy-motion.html')
  await created(
    createThread(page.request, project, {
      path: '/busy-motion.html',
      selector: '[data-testid="note"]',
      authorName: 'Nico',
    }),
  )
  await page.reload()
  await expect(pinBy(page, 'Nico')).toBeVisible()
  await page.waitForTimeout(800)
  const idle = await widgetFrames(page)
  await page.waitForTimeout(3000)
  expect((await widgetFrames(page)) - idle).toBeLessThan(10)
  const before = await widgetFrames(page)
  const started = Date.now()
  await sweepTiles(page, 3000)
  const seconds = (Date.now() - started) / 1000
  expect((await widgetFrames(page)) - before).toBeLessThanOrEqual(Math.ceil(seconds * 62))
  const settledAt = await widgetFrames(page)
  await page.waitForTimeout(1000)
  expect((await widgetFrames(page)) - settledAt).toBeLessThan(10)
})

test('busy page motion requests no widget frames when no pins are on the page', async ({
  page,
}) => {
  await openWithReview(page, 'busy-motion.html')
  await expect(commentButton(page)).toBeVisible()
  await tack(page)
    .getByRole('button', { name: /^Comments/ })
    .click()
  await expect(tack(page).getByRole('dialog', { name: 'Comments' })).toBeVisible()
  await page.waitForTimeout(800)
  const before = await widgetFrames(page)
  await sweepTiles(page, 3000)
  expect((await widgetFrames(page)) - before).toBe(0)
})

test('the name is asked once', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await pick(page, '[data-testid=card-coffee] h2')
  await expect(nameField(page)).toBeVisible()
  await post(page, 'First', 'Rodrigo')
  await pick(page, '[data-testid=card-books] h2')
  await expect(bodyField(page)).toBeFocused()
  await expect(nameField(page)).toHaveCount(0)
  await post(page, 'Second')
  await expect(pinBy(page, 'Rodrigo')).toHaveCount(2)
  await page.reload()
  await ready(page)
  await pick(page, '[data-testid=card-garden] h2')
  await expect(nameField(page)).toHaveCount(0)
})

test('a pin hides when its element is hidden and returns when shown', async ({ page }) => {
  const project = await openWithReview(page, 'basic.html')
  await created(
    createThread(page.request, project, {
      path: '/basic.html',
      selector: '[data-testid="card-books"]',
      authorName: 'Nico',
    }),
  )
  await page.reload()
  const pin = pinBy(page, 'Nico')
  await expect(pin).toBeVisible()
  const toggle = (value: string) =>
    page.evaluate((v) => {
      const el = document.querySelector('[data-testid="card-books"]') as HTMLElement
      el.style.display = v
    }, value)
  await toggle('none')
  await expect(pin).toHaveCount(0)
  await toggle('')
  await expect(pin).toBeVisible()
  await page.evaluate(() => {
    ;(document.querySelector('.cards') as HTMLElement).style.visibility = 'hidden'
  })
  await expect(pin).toHaveCount(0)
})

test('the saved record has no typed values, sheet-hidden or ignored text', async ({ page }) => {
  await openWithReview(page, 'pins.html')
  await ready(page)
  await page.locator('#email-input').fill('typed-secret-123')
  await page.locator('#email-input').blur()
  const bodies: Record<string, unknown>[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/v1/threads')) bodies.push(r.postDataJSON())
  })
  const form = await boxOf(page.locator('#signup'))
  await pickAt(page, form.x + form.width - 6, form.y + 6)
  await post(page, 'Form feedback', 'Rodrigo')
  expect(bodies).toHaveLength(1)
  const sent = bodies[0] as {
    anchor: { selector: string; text: string }
    element: { text: string; markup: string }
  }
  expect(sent.anchor.selector).toContain('signup')
  const saved = JSON.stringify(sent)
  expect(sent.element.text).toContain('Visible label')
  expect(sent.element.markup).toContain('Visible label')
  expect(saved).not.toContain('typed-secret-123')
  expect(saved).not.toContain('Sheet hidden')
  expect(saved).not.toContain('Ignored private')
})

test('Escape and Cancel discard the draft and post nothing', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  const posts: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  await pick(page, '[data-testid=card-coffee]')
  await expect(tack(page).locator('.target')).toBeVisible()
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('Half written')
  await bodyField(page).press('Escape')
  await expect(composer(page)).toHaveCount(0)
  await expect(tack(page).locator('.target')).toHaveCount(0)
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')

  await pick(page, '[data-testid=card-coffee]')
  await expect(bodyField(page)).toHaveValue('')
  await bodyField(page).fill('Another')
  await tack(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(composer(page)).toHaveCount(0)
  await expect(commentButton(page)).toBeFocused()
  await page.waitForTimeout(200)
  expect(posts).toEqual([])
  await expect(pins(page)).toHaveCount(0)
})

test('a click outside the composer keeps it open with its text', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await pick(page, '[data-testid=card-coffee]')
  await bodyField(page).fill('Keep me')
  await page.locator('#counter-button').click()
  await expect(page.locator('#counter')).toHaveText('1')
  await page.mouse.click(8, 400)
  await expect(composer(page)).toBeVisible()
  await expect(bodyField(page)).toHaveValue('Keep me')
})

test('a click outside closes an empty new comment, but not one with a name typed', async ({
  page,
}) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await pick(page, 'h1')
  await page.locator('#counter-button').click()
  await expect(composer(page)).toHaveCount(0)
  await expect(page.locator('#counter-button')).toBeFocused()
  await pick(page, 'h1')
  await nameField(page).fill('Ann')
  await page.locator('#counter-button').click()
  await expect(composer(page)).toBeVisible()
})

test('a save refused for the address names the origin', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await page.route('http://localhost:8787/v1/threads', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 403, json: { error: 'origin_not_allowed' } })
      : route.continue(),
  )
  await pick(page, '[data-testid=card-books]')
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('Blocked')
  await postButton(page).click()
  await expect(tack(page).getByRole('alert')).toHaveText(
    "Comments can't be saved from this address. Ask the project owner to add http://localhost:4173 to the project.",
  )
  await expect(bodyField(page)).toHaveValue('Blocked')
})

test('a failed save shows an error, keeps the text, and a retry succeeds', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  const fail = (route: import('@playwright/test').Route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue()
  await page.route('http://localhost:8787/v1/threads', fail)
  await pick(page, '[data-testid=card-books]')
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('Retry me')
  await postButton(page).click()
  await expect(tack(page).getByRole('alert')).toHaveText("Couldn't save. Try again.")
  await expect(composer(page)).toBeVisible()
  await expect(bodyField(page)).toBeFocused()
  await expect(bodyField(page)).toHaveValue('Retry me')
  await expect(nameField(page)).toHaveValue('Rodrigo')
  await expect(postButton(page)).toBeEnabled()
  await page.unroute('http://localhost:8787/v1/threads', fail)
  await postButton(page).click()
  await expect(composer(page)).toHaveCount(0)
  await expect(pinBy(page, 'Rodrigo')).toBeVisible()
})

test('Post is disabled for an empty, blank or too long body and a missing name', async ({
  page,
}) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await pick(page, '[data-testid=card-books]')
  await expect(postButton(page)).toBeDisabled()
  await nameField(page).fill('Rodrigo')
  await expect(postButton(page)).toBeDisabled()
  await bodyField(page).fill('   \n  ')
  await expect(postButton(page)).toBeDisabled()
  await bodyField(page).fill('x'.repeat(5001))
  await expect(postButton(page)).toBeDisabled()
  await bodyField(page).fill('x'.repeat(5000))
  await expect(postButton(page)).toBeEnabled()
  await nameField(page).fill('   ')
  await expect(postButton(page)).toBeDisabled()
  await nameField(page).fill('n'.repeat(61))
  await expect(postButton(page)).toBeDisabled()
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('   ')
  await bodyField(page).press('Meta+Enter')
  await bodyField(page).press('Control+Enter')
  await expect(composer(page)).toBeVisible()
})

test('Cmd or Ctrl with Enter posts', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await pick(page, '[data-testid=card-books]')
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('Quick')
  await bodyField(page).press('Control+Enter')
  await expect(composer(page)).toHaveCount(0)
  await expect(pinBy(page, 'Rodrigo')).toBeVisible()
})

test('typing c in the composer types a c and the page sees no keys', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await pick(page, '[data-testid=card-books]')
  const before = await page.evaluate(() => (window as unknown as { __keys: string[] }).__keys)
  await bodyField(page).click()
  await page.keyboard.type('cCc x')
  await expect(bodyField(page)).toHaveValue('cCc x')
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
  await nameField(page).click()
  await page.keyboard.type('ccc')
  await expect(nameField(page)).toHaveValue('ccc')
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => (window as unknown as { __keys: string[] }).__keys)).toEqual(
    before,
  )
  await expect(composer(page)).toBeVisible()
})

const faded = (page: Page) => tack(page).locator('.pin.faded')
const BOOKS_CARD = '[data-testid="card-books"]'

test('a pin stays where it was, faded, when its element is removed', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await pick(page, BOOKS_CARD)
  await post(page, 'Keep me', 'Ann')
  await expect(threadCard(page)).toBeVisible()
  await page.keyboard.press('Escape')
  const before = await boxOf(pins(page))
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="card-books"]') as HTMLElement
    el.replaceWith(Object.assign(document.createElement('div'), { style: 'height: 900px' }))
  })
  await expect(faded(page)).toHaveCount(1)
  const after = await boxOf(pins(page))
  expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(2)
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(2)
  await faded(page).click()
  await expect(threadCard(page)).toBeVisible()
  const card = await boxOf(threadCard(page))
  expect(Math.abs(card.x - after.x)).toBeLessThan(400)
})

test('a page that renders late never shows the pin away from its element', async ({ page }) => {
  const project = await openWithReview(page, 'basic.html')
  await ready(page)
  await pick(page, BOOKS_CARD)
  await post(page, 'Late', 'Ann')
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const w = window as unknown as { __faded: boolean }
      w.__faded = false
      const el = document.querySelector('[data-testid="card-books"]') as HTMLElement
      const parent = el.parentElement as HTMLElement
      el.remove()
      setTimeout(() => parent.append(el), 500)
      const watch = () => {
        const root = document.querySelector('tack-root')?.shadowRoot
        if (root?.querySelector('.pin.faded')) w.__faded = true
        requestAnimationFrame(watch)
      }
      watch()
    })
  })
  await openWithReview(page, 'basic.html', { project })
  await expect(pinBy(page, 'Ann')).toBeVisible()
  await page.waitForTimeout(1200)
  expect(await page.evaluate(() => (window as unknown as { __faded: boolean }).__faded)).toBe(false)
})

test('an older comment gets a spot on a visit, and keeps its pin after that', async ({ page }) => {
  const project = await openWithReview(page, 'basic.html')
  const old = await created(
    createThread(page.request, project, {
      path: '/basic.html',
      selector: BOOKS_CARD,
      authorName: 'Nico',
    }),
  )
  const url = (r: { url(): string }) => r.url().endsWith(`/threads/${old.id}/position`)
  const saved = page.waitForResponse((r) => url(r) && r.request().method() === 'PATCH')
  await page.reload()
  expect((await saved).status()).toBe(204)
  await page.goto(`${FIXTURES}/basic.html?tack-key=${project.key}&tack-remove=card-books`)
  await expect(faded(page)).toHaveCount(1)
})

test('posting still works when the element disappears after picking', async ({ page }) => {
  const project = await openWithReview(page, 'pins.html')
  await ready(page)
  await pick(page, '#removable')
  await page.evaluate(() => document.getElementById('removable')?.remove())
  await expect(composer(page)).toBeVisible()
  const thread = await post(page, 'Where did it go', 'Rodrigo')
  const list = await (await apiClient(page.request, project).get('/threads?status=all')).json()
  const saved = list.threads.find((t: { id: string }) => t.id === thread.id)
  expect(saved.anchor.selector).toContain('removable')
  expect(saved.element.text).toBe('Temporary banner')
  await expect(tack(page).locator('.pin.faded')).toHaveCount(1)
})

test('two people see each other’s pins in their own colours', async ({ page, browser }) => {
  const project = await openWithReview(page, 'basic.html')
  await ready(page)
  const second = await openAsSecondPerson(browser, project, 'basic.html')
  await ready(second.page)
  await pick(page, '[data-testid=card-coffee] h2')
  const a = await post(page, 'From A', 'Ana Lopez')
  await expect(pinBy(second.page, 'Ana Lopez')).toHaveCount(0)
  await second.page.reload()
  const pinA = pinBy(second.page, 'Ana Lopez')
  await expect(pinA).toBeVisible()
  await expect(pinA).toHaveText('AL')
  expect(await faceColor(pinA)).toBe(rgb(personColor(a.createdBy.id)))

  await pick(second.page, '[data-testid=card-books] h2')
  const b = await post(second.page, 'From B', 'Ben')
  expect(b.createdBy.id).not.toBe(a.createdBy.id)
  expect(await faceColor(pinBy(second.page, 'Ben'))).toBe(rgb(personColor(b.createdBy.id)))

  let other = { id: b.createdBy.id, name: 'Ben' }
  for (let i = 0; personColor(other.id) === personColor(a.createdBy.id) && i < 20; i++) {
    const name = `Extra ${i}`
    const spots = [
      '[data-testid="card-garden"]',
      '[data-testid="card-private"]',
      '#long',
      'body > main:nth-of-type(1) > h1:nth-of-type(1)',
    ]
    const res = await created(
      createThread(page.request, project, {
        path: '/basic.html',
        selector: spots[i % spots.length],
        offsetX: 10 + Math.floor(i / spots.length) * 20,
        offsetY: 50,
        authorName: name,
      }),
    )
    other = { id: res.createdBy.id, name }
  }
  await second.page.reload()
  const colorA = await faceColor(pinBy(second.page, 'Ana Lopez'))
  const colorOther = await faceColor(pinBy(second.page, other.name).first())
  expect(colorA).not.toBe(colorOther)
  await second.context.close()
})

test('pins of two close elements cluster into one with a count', async ({ page }) => {
  const project = await openWithReview(page, 'pins.html')
  for (const [selector, authorName] of [
    ['#near-a', 'Ana'],
    ['#near-b', 'Ben'],
  ]) {
    await created(createThread(page.request, project, { selector, authorName }))
  }
  await created(createThread(page.request, project, { selector: H1, authorName: 'Cat' }))
  await page.reload()
  await expect(pinBy(page, 'Cat')).toBeVisible()
  const cluster = tack(page).getByRole('button', { name: '2 comments' })
  await expect(cluster).toBeVisible()
  await expect(cluster).toHaveText('2')
  await expect(pinBy(page, 'Ana')).toHaveCount(0)
  await expect(pins(page)).toHaveCount(2)
})

test('a pin inside a scrolling container hides when scrolled out and returns', async ({ page }) => {
  const project = await openWithReview(page, 'pins.html')
  await created(
    createThread(page.request, project, {
      selector: '#in-scroller',
      text: 'Inside the scroller',
      authorName: 'Nico',
    }),
  )
  await page.reload()
  const pin = pinBy(page, 'Nico')
  await expect(pin).toBeVisible()
  const scroller = page.locator('#scroller')
  await scroller.evaluate((el) => {
    el.scrollTop = 400
  })
  await expect(pin).toHaveCount(0)
  await scroller.evaluate((el) => {
    el.scrollTop = 0
  })
  await expect(pin).toBeVisible()
  const [p, target] = [await boxOf(pin), await boxOf(page.locator('#in-scroller'))]
  expect(Math.abs(p.y + p.height - (target.y + target.height / 2))).toBeLessThanOrEqual(1)
})

test('a thread on another page draws no pin here', async ({ page }) => {
  const project = await openWithReview(page, 'pins.html')
  await created(
    createThread(page.request, project, { path: '/other.html', selector: H1, authorName: 'Ana' }),
  )
  await created(createThread(page.request, project, { selector: H1, authorName: 'Ben' }))
  await page.reload()
  await expect(pinBy(page, 'Ben')).toBeVisible()
  await expect(pinBy(page, 'Ana')).toHaveCount(0)
  await expect(pins(page)).toHaveCount(1)
})

test('elements whose ids need escaping keep their pins across a reload', async ({ page }) => {
  await openWithReview(page, 'pins.html')
  await ready(page)
  const ids = ['1st-card', 'a"quote', 'sp ace:colon']
  const sent: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/v1/threads')) {
      sent.push((r.postDataJSON() as { anchor: { selector: string } }).anchor.selector)
    }
  })
  for (const [i, id] of ids.entries()) {
    await pick(page, `[id='${id.replace(/'/g, "\\'")}']`)
    await post(page, `On ${id}`, i === 0 ? 'Rodrigo' : undefined)
  }
  expect(sent).toHaveLength(3)
  for (const selector of sent) expect(selector.startsWith('#')).toBe(true)
  await page.reload()
  await expect(pinBy(page, 'Rodrigo')).toHaveCount(3)
  for (const id of ids) {
    const el = await boxOf(page.locator(`[id='${id.replace(/'/g, "\\'")}']`))
    const centre = { x: el.x + el.width / 2, y: el.y + el.height / 2 }
    const found = await pinBy(page, 'Rodrigo').evaluateAll(
      (nodes, c) =>
        nodes.some((n) => {
          const r = n.getBoundingClientRect()
          return Math.abs(r.left - c.x) <= 1 && Math.abs(r.bottom - c.y) <= 1
        }),
      centre,
    )
    expect(found, id).toBe(true)
  }
})

test('pins are buttons in the order their threads were created', async ({ page }) => {
  const project = await openWithReview(page, 'pins.html')
  for (const [selector, authorName] of [
    ['#removable', 'Ann'],
    [H1, 'Ben'],
    ['#\\31 st-card', 'Cat'],
  ]) {
    await created(createThread(page.request, project, { selector, authorName }))
  }
  await page.reload()
  await expect(pins(page)).toHaveCount(3)
  await pinBy(page, 'Ann').focus()
  const focused = () =>
    page.evaluate(
      () =>
        document
          .querySelector('tack-root')
          ?.shadowRoot?.activeElement?.getAttribute('aria-label') ?? null,
    )
  expect(await focused()).toMatch(/^Comment by Ann/)
  await page.keyboard.press('Tab')
  expect(await focused()).toMatch(/^Comment by Ben/)
  await page.keyboard.press('Tab')
  expect(await focused()).toMatch(/^Comment by Cat/)
})

test('in comment mode a pin does not block picking the element beneath it', async ({ page }) => {
  const project = await openWithReview(page, 'pins.html')
  await created(createThread(page.request, project, { selector: '#removable', authorName: 'Ann' }))
  await page.reload()
  const pin = pinBy(page, 'Ann')
  await expect(pin).toBeVisible()
  await page.keyboard.press('c')
  await expect(pin).toBeVisible()
  const p = await boxOf(pin)
  await page.mouse.click(p.x + p.width / 2, p.y + p.height / 2)
  await expect(composer(page)).toBeVisible()
  const target = await boxOf(tack(page).locator('.target'))
  const el = await boxOf(page.locator('#removable'))
  expect(Math.abs(target.x - el.x)).toBeLessThan(2)
  expect(Math.abs(target.width - el.width)).toBeLessThan(3)
})

test('the widget is idle on a static page with pins', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __frames: number }
    w.__frames = 0
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (cb) => {
      w.__frames++
      return raf(cb)
    }
  })
  const project = await openWithReview(page, 'pins.html')
  await created(createThread(page.request, project, { selector: H1, authorName: 'Ann' }))
  await page.reload()
  await expect(pinBy(page, 'Ann')).toBeVisible()
  await page.waitForTimeout(500)
  const frames = () => page.evaluate(() => (window as unknown as { __frames: number }).__frames)
  const settled = await frames()
  await page.waitForTimeout(1000)
  expect(await frames()).toBe(settled)
  await page.evaluate(() => document.body.append(document.createElement('div')))
  await expect.poll(frames).toBeGreaterThan(settled)
  await page.waitForTimeout(900)
  const after = await frames()
  await page.waitForTimeout(1000)
  expect(await frames()).toBe(after)
})

test('a failed thread list shows an error line and the widget stays usable', async ({ page }) => {
  await page.route(
    (url) => url.origin === 'http://localhost:8787' && url.pathname === '/v1/threads',
    (route) => (route.request().method() === 'GET' ? route.abort() : route.continue()),
  )
  await openWithReview(page, 'basic.html')
  await ready(page)
  await expect(tack(page).getByRole('status')).toHaveText("Comments couldn't load. Try reloading.")
  await pick(page, '[data-testid=card-books]')
  await post(page, 'Still works', 'Rodrigo')
  await expect(pinBy(page, 'Rodrigo')).toBeVisible()
})

type Counts = { createHTMLDocument: number; querySelectorAll: number }
const counts = (page: Page) =>
  page.evaluate(() => ({ ...(window as unknown as { __counts: Counts }).__counts }))

async function busyPage(page: Page) {
  const project = await openWithReview(page, 'busy.html')
  const rows: [string, string, string][] = [
    ['mover', 'Moving banner', 'Ana'],
    ['first', 'First static row', 'Ben'],
    ['second', 'Second static row', 'Cat'],
    ['third', 'Third static row', 'Dan'],
    ['swap', 'Swappable row', 'Eve'],
  ]
  for (const [id, text, authorName] of rows) {
    await created(
      createThread(page.request, project, {
        path: '/busy.html',
        selector: `[data-testid="${id}"]`,
        text,
        offsetX: 0,
        offsetY: 50,
        authorName,
      }),
    )
  }
  await page.reload()
  await expect(pins(page)).toHaveCount(5)
  return project
}

test('a page that changes every frame costs a bounded amount of anchor work', async ({ page }) => {
  await busyPage(page)
  await page.waitForTimeout(300)
  const before = await counts(page)
  await page.waitForTimeout(2000)
  const after = await counts(page)
  const documents = after.createHTMLDocument - before.createHTMLDocument
  const queries = after.querySelectorAll - before.querySelectorAll
  expect(documents).toBeGreaterThanOrEqual(5)
  expect(documents).toBeLessThanOrEqual(60)
  expect(queries).toBeLessThanOrEqual(80)

  for (let i = 0; i < 5; i++) {
    const gap = await page.evaluate(() => {
      const mover = document.querySelector('[data-testid="mover"]') as Element
      const pin = document
        .querySelector('tack-root')
        ?.shadowRoot?.querySelector('[aria-label^="Comment by Ana"]') as Element
      return Math.abs(pin.getBoundingClientRect().left - mover.getBoundingClientRect().left)
    })
    expect(gap).toBeLessThanOrEqual(2.5)
    await page.waitForTimeout(50)
  }
})

test('a pin finds its element again when the page swaps it for a new node', async ({ page }) => {
  await busyPage(page)
  await page.evaluate(() => {
    const old = document.querySelector('[data-testid="swap"]') as Element
    const fresh = old.cloneNode(true) as HTMLElement
    old.remove()
    document.getElementById('lower')?.append(fresh)
  })
  const pin = pinBy(page, 'Eve')
  const fresh = page.locator('[data-testid="swap"]')
  await expect
    .poll(
      async () => {
        const [p, el] = [await boxOf(pin), await boxOf(fresh)]
        return Math.max(Math.abs(p.x - el.x), Math.abs(p.y + p.height - (el.y + el.height / 2)))
      },
      { timeout: 1000 },
    )
    .toBeLessThanOrEqual(1)
})

test('Escape and Cmd or Ctrl with Enter do nothing while composing text', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  const posts: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  await pick(page, '[data-testid=card-books]')
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('かな')
  const send = (init: {
    key: string
    ctrlKey?: boolean
    metaKey?: boolean
    isComposing?: boolean
  }) =>
    bodyField(page).evaluate(
      (el, init) =>
        el.dispatchEvent(
          new KeyboardEvent('keydown', {
            ...init,
            bubbles: true,
            composed: true,
            cancelable: true,
          }),
        ),
      init,
    )
  await send({ key: 'Escape', isComposing: true })
  await expect(composer(page)).toBeVisible()
  await send({ key: 'Enter', ctrlKey: true, isComposing: true })
  await send({ key: 'Enter', metaKey: true, isComposing: true })
  await page.waitForTimeout(200)
  await expect(composer(page)).toBeVisible()
  await expect(bodyField(page)).toHaveValue('かな')
  expect(posts).toEqual([])
  await send({ key: 'Escape' })
  await expect(composer(page)).toHaveCount(0)
})

test('a route change with a draft open still saves the page it was picked on', async ({ page }) => {
  await openWithReview(page, 'pins.html')
  await ready(page)
  await pick(page, '#removable')
  await page.evaluate(() => history.pushState({}, '', '/pins-b.html'))
  await expect(composer(page)).toBeVisible()
  const thread = (await post(page, 'Picked on A', 'Rodrigo')) as unknown as {
    pagePath: string
    pageUrl: string
  }
  expect(thread.pagePath).toBe('/pins.html')
  expect(new URL(thread.pageUrl).pathname).toBe('/pins.html')
})

test('Cancel, comment mode and picking are all off while a save is in flight', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  let posts = 0
  await page.route('http://localhost:8787/v1/threads', async (route) => {
    if (route.request().method() === 'POST') {
      posts++
      await new Promise((resolve) => setTimeout(resolve, 1500))
    }
    await route.continue()
  })
  await pick(page, '[data-testid=card-books]')
  const books = await boxOf(page.locator('[data-testid=card-books]'))
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('Slow save')
  await postButton(page).click()
  await expect(postButton(page)).toHaveAttribute('aria-busy', 'true')
  await expect(postButton(page)).toBeDisabled()
  await expect(tack(page).getByRole('button', { name: 'Cancel' })).toBeDisabled()
  await bodyField(page).press('Escape')
  await expect(composer(page)).toBeVisible()
  await page.mouse.click(8, 500)
  await page.keyboard.press('c')
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
  await commentButton(page).click()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
  const coffee = await boxOf(page.locator('[data-testid=card-coffee]'))
  await page.mouse.click(coffee.x + coffee.width / 2, coffee.y + coffee.height / 2)
  await expect(page.locator('#counter')).toHaveText('0')
  const target = await boxOf(tack(page).locator('.target'))
  expect(Math.abs(target.x - books.x)).toBeLessThan(2)
  expect(Math.abs(target.y - books.y)).toBeLessThan(2)
  await expect(composer(page)).toHaveCount(0, { timeout: 5000 })
  const pin = await boxOf(pinBy(page, 'Rodrigo'))
  expect(pin.x).toBeGreaterThanOrEqual(books.x)
  expect(pin.x).toBeLessThanOrEqual(books.x + books.width)
  expect(posts).toBe(1)
})

test('events from inside the widget never reach page listeners', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { __seen: string[] }).__seen = seen
    for (const type of ['paste', 'click', 'focusin', 'input', 'keydown', 'pointerdown']) {
      document.addEventListener(type, () => seen.push(type))
    }
  })
  const seen = () => page.evaluate(() => (window as unknown as { __seen: string[] }).__seen)
  await pick(page, '[data-testid=card-books]')
  await nameField(page).click()
  await page.keyboard.type('Rodrigo')
  await bodyField(page).click()
  await page.keyboard.type('Hello')
  await bodyField(page).evaluate((el) =>
    el.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, composed: true, cancelable: true }),
    ),
  )
  await composer(page).click({ position: { x: 4, y: 4 } })
  await tack(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(composer(page)).toHaveCount(0)
  await expect(commentButton(page)).toBeFocused()
  await pick(page, '[data-testid=card-garden]')
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('Picked again')
  await postButton(page).click()
  await expect(threadCard(page)).toBeFocused()
  const pin = pinBy(page, 'Rodrigo')
  await pin.click()
  await expect(threadCard(page)).toHaveCount(0)
  expect(await seen()).toEqual([])
})

test('Enter in the name field moves to the comment field and posts nothing', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  const posts: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  await pick(page, '[data-testid=card-books]')
  await expect(nameField(page)).toBeFocused()
  await expect(nameField(page)).toHaveAttribute('placeholder', 'Your name')
  await bodyField(page).fill('Ready to go')
  await nameField(page).fill('Rodrigo')
  await nameField(page).press('Enter')
  await expect(bodyField(page)).toBeFocused()
  await page.waitForTimeout(200)
  expect(posts).toEqual([])
  await expect(composer(page)).toBeVisible()
  await bodyField(page).press('Control+Enter')
  await expect(threadCard(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(pinBy(page, 'Rodrigo')).toBeFocused()
})

test('picking again while a draft is open moves it and keeps the text', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await pick(page, '[data-testid=card-books]')
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('Moving this')
  await commentButton(page).click()
  const coffee = await boxOf(page.locator('[data-testid=card-coffee]'))
  await page.mouse.click(coffee.x + coffee.width / 2, coffee.y + coffee.height / 2)
  await expect(bodyField(page)).toBeFocused()
  await expect(bodyField(page)).toHaveValue('Moving this')
  const target = await boxOf(tack(page).locator('.target'))
  expect(Math.abs(target.x - coffee.x)).toBeLessThan(2)
  expect(Math.abs(target.y - coffee.y)).toBeLessThan(2)
})

function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

function inside(a: Box, viewport: { width: number; height: number }) {
  return (
    a.x >= 0 && a.y >= 0 && a.x + a.width <= viewport.width && a.y + a.height <= viewport.height
  )
}

for (const id of ['middle', 'right-edge', 'bottom-edge']) {
  test(`the composer does not cover the element: ${id}`, async ({ page }) => {
    await openWithReview(page, 'placement.html')
    await ready(page)
    await pick(page, `#${id}`)
    const card = await boxOf(composer(page))
    const el = await boxOf(page.locator(`#${id}`))
    expect(overlaps(card, el)).toBe(false)
    expect(inside(card, { width: 1280, height: 800 })).toBe(true)
  })
}

test('the composer fits a phone-width viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openWithReview(page, 'placement.html')
  await ready(page)
  await pick(page, '#phone')
  await composer(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const card = await boxOf(composer(page))
  expect(inside(card, { width: 390, height: 844 })).toBe(true)
  expect(overlaps(card, await boxOf(page.locator('#phone')))).toBe(false)
})

test('a stalled save times out, shows the error and unlocks the composer', async ({ page }) => {
  await page.clock.install()
  await openWithReview(page, 'basic.html')
  await ready(page)
  let posts = 0
  await page.route('http://localhost:8787/v1/threads', (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    posts++
  })
  await pick(page, '[data-testid=card-books]')
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('Stalled')
  await postButton(page).click()
  await expect(postButton(page)).toHaveAttribute('aria-busy', 'true')
  const cancel = tack(page).getByRole('button', { name: 'Cancel' })
  await expect(cancel).toBeDisabled()
  await page.clock.runFor(14_000)
  await expect(cancel).toBeDisabled()
  await page.clock.runFor(1_000)
  await expect(tack(page).getByRole('alert')).toHaveText("Couldn't save. Try again.")
  await expect(cancel).toBeEnabled()
  await expect(bodyField(page)).toHaveValue('Stalled')
  await expect(bodyField(page)).toBeFocused()
  expect(posts).toBe(1)
  await cancel.click()
  await expect(composer(page)).toHaveCount(0)
})

test('Escape with keyCode 229 does not close the composer', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await ready(page)
  await pick(page, '[data-testid=card-books]')
  await bodyField(page).fill('IME text')
  await bodyField(page).evaluate((el) => {
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      composed: true,
      cancelable: true,
    })
    Object.defineProperty(event, 'keyCode', { value: 229 })
    el.dispatchEvent(event)
  })
  await page.waitForTimeout(100)
  await expect(composer(page)).toBeVisible()
  await expect(bodyField(page)).toHaveValue('IME text')
})

const COFFEE_CARD = '[data-testid="card-coffee"]'
const pinTip = async (page: Page) => {
  const box = await boxOf(pins(page))
  return { x: box.x, y: box.y + box.height }
}

async function dragPin(page: Page, to: { x: number; y: number }, drop = true) {
  const box = await boxOf(pins(page))
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2)
  await page.mouse.move(to.x, to.y)
  if (drop) await page.mouse.up()
}

const moveSaved = (page: Page) =>
  page.waitForResponse(
    (r) => r.url().endsWith('/position') && r.request().method() === 'PATCH' && r.status() === 200,
  )

async function withPin(page: Page, fixture = 'basic.html') {
  const project = await openWithReview(page, fixture)
  const thread = await created(
    createThread(page.request, project, {
      path: `/${fixture}`,
      selector: fixture === 'basic.html' ? COFFEE_CARD : '[data-testid="shared"]',
      authorName: 'Nico',
    }),
  )
  await page.reload()
  await expect(pins(page)).toHaveCount(1)
  return { project, thread }
}

test('a dragged pin belongs to what it was dropped on', async ({ page }) => {
  await withPin(page)
  const target = await boxOf(page.locator(BOOKS_CARD))
  const saved = moveSaved(page)
  await dragPin(page, { x: target.x + 60, y: target.y + 30 })
  await saved
  await expect(threadCard(page)).toHaveCount(0)
  const dropped = await pinTip(page)
  await page.reload()
  await expect(pins(page)).toHaveCount(1)
  const after = await pinTip(page)
  expect(Math.abs(after.x - dropped.x)).toBeLessThanOrEqual(2)
  expect(Math.abs(after.y - dropped.y)).toBeLessThanOrEqual(2)
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="card-books"]') as HTMLElement
    el.style.marginTop = '100px'
  })
  await expect.poll(async () => Math.round((await pinTip(page)).y - after.y)).toBe(100)
})

test('a pin dropped on the empty page stays there and does not fade', async ({ page }) => {
  await withPin(page)
  const saved = moveSaved(page)
  await dragPin(page, { x: 60, y: 420 })
  await saved
  const dropped = await pinTip(page)
  await page.reload()
  await expect(pins(page)).toHaveCount(1)
  const after = await pinTip(page)
  expect(Math.hypot(after.x - dropped.x, after.y - dropped.y)).toBeLessThanOrEqual(2)
  await expect(faded(page)).toHaveCount(0)
})

test('a tiny movement is still a click', async ({ page }) => {
  await withPin(page)
  const box = await boxOf(pins(page))
  await page.mouse.move(box.x + 14, box.y + 14)
  await page.mouse.down()
  await page.mouse.move(box.x + 16, box.y + 15)
  await page.mouse.up()
  await expect(threadCard(page)).toBeVisible()
})

test('Escape during a drag puts the pin back and keeps the card open', async ({ page }) => {
  await withPin(page)
  await pins(page).click()
  await expect(threadCard(page)).toBeVisible()
  const before = await pinTip(page)
  const cardBefore = await boxOf(threadCard(page))
  await dragPin(page, { x: 700, y: 500 }, false)
  await expect.poll(async () => (await boxOf(threadCard(page))).x).not.toBe(cardBefore.x)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(threadCard(page)).toBeVisible()
  const after = await pinTip(page)
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThanOrEqual(3)
})

test('a sync during a drag leaves the pin under the pointer, and the drop wins', async ({
  page,
}) => {
  await page.clock.install()
  await withPin(page)
  await dragPin(page, { x: 700, y: 500 }, false)
  const held = await pinTip(page)
  await page.clock.runFor(6_000)
  const listed = page.waitForResponse((r) => r.url().includes('/v1/threads?') && r.ok())
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await listed
  await page.clock.runFor(100)
  expect(await pinTip(page)).toEqual(held)
  const saved = moveSaved(page)
  await page.mouse.up()
  await saved
  await page.clock.runFor(1_500)
  const after = await pinTip(page)
  expect(Math.hypot(after.x - held.x, after.y - held.y)).toBeLessThanOrEqual(5)
})

test('a move that cannot be saved goes back with a notice', async ({ page }) => {
  await withPin(page)
  const before = await pinTip(page)
  await page.route('**/position', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 500,
          json: { error: 'x' },
          headers: { 'access-control-allow-origin': '*' },
        })
      : route.continue(),
  )
  await dragPin(page, { x: 700, y: 500 })
  await expect(tack(page).getByRole('status')).toHaveText("Couldn't save. Try again.")
  await expect
    .poll(async () => {
      const at = await pinTip(page)
      return Math.hypot(at.x - before.x, at.y - before.y)
    })
    .toBeLessThanOrEqual(3)
})

test('switching state during a drag lets go of the pin', async ({ page }) => {
  await withPin(page, 'states.html')
  await page.evaluate(() => {
    const url = new URL(location.href)
    url.searchParams.set('state', 'b')
    history.replaceState({}, '', url)
  })
  await expect(pins(page)).toHaveCount(0)
  await tack(page)
    .getByRole('button', { name: /^Comments/ })
    .click()
  const other = tack(page).getByRole('link', { name: /^Nico,/ })
  await expect(other).toBeVisible()
  await page.evaluate(() => {
    const url = new URL(location.href)
    url.searchParams.delete('state')
    history.replaceState({}, '', url)
  })
  await expect(pins(page)).toHaveCount(1)
  await dragPin(page, { x: 400, y: 300 }, false)
  await page.evaluate(() => {
    const url = new URL(location.href)
    url.searchParams.set('state', 'b')
    history.replaceState({}, '', url)
  })
  await page.waitForTimeout(700)
  await page.mouse.up()
  await expect(tack(page).getByRole('link', { name: /^Nico,/ })).toBeVisible()
})

test('Place on page moves a lost thread with a click and opens it', async ({ page }) => {
  const project = await openWithReview(page, 'basic.html')
  await created(
    createThread(page.request, project, {
      path: '/basic.html',
      selector: '[data-testid="never-there"]',
      authorName: 'Nico',
    }),
  )
  await page.evaluate(() => localStorage.setItem('tack:name', 'Ann'))
  await page.reload()
  await tack(page)
    .getByRole('button', { name: /^Comments/ })
    .click()
  await tack(page)
    .getByRole('button', { name: /^Nico,/ })
    .click()
  const list = tack(page).getByRole('dialog', { name: 'Comments' })
  const place = async () => {
    await list.getByRole('button', { name: 'More' }).click()
    await expect(list.getByRole('button', { name: 'Delete thread' })).toHaveCount(0)
    await list.getByRole('button', { name: 'Place on page' }).click()
  }
  await place()
  await expect(tack(page).locator('.bar-hint')).toContainText('Click where this comment belongs')
  await page.keyboard.press('Escape')
  await expect(tack(page).locator('.bar-hint')).toHaveCount(0)
  await expect(pins(page)).toHaveCount(0)

  await tack(page)
    .getByRole('button', { name: /^Comments/ })
    .click()
  await tack(page)
    .getByRole('button', { name: /^Nico,/ })
    .click()
  await place()
  const box = await boxOf(page.locator(BOOKS_CARD))
  const saved = moveSaved(page)
  await page.mouse.click(box.x + 30, box.y + 30)
  await saved
  await expect(threadCard(page)).toBeVisible()
  await expect(pinBy(page, 'Nico')).toBeVisible()
  await expect(composer(page)).toHaveCount(0)
})

test('hiding pins in the middle of a drag lets go of the pin', async ({ page }) => {
  await withPin(page)
  const before = await pinTip(page)
  let moves = 0
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && r.postData()?.includes('viewport')) moves++
  })
  await dragPin(page, { x: 700, y: 500 }, false)
  await page.keyboard.press('Shift+C')
  await expect(pins(page)).toHaveCount(0)
  await page.mouse.up()
  await page.keyboard.press('Shift+C')
  await expect(pins(page)).toHaveCount(1)
  await page.mouse.move(before.x + 14, before.y - 14)
  await page.mouse.move(before.x + 18, before.y - 10)
  await page.mouse.move(before.x + 8, before.y - 8)
  const after = await pinTip(page)
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThanOrEqual(3)
  expect(moves).toBe(0)
})

test('Place on page also works on an empty part of the page', async ({ page }) => {
  await withPin(page)
  await pins(page).click()
  await threadCard(page).getByRole('button', { name: 'More' }).click()
  await threadCard(page).getByRole('button', { name: 'Place on page' }).click()
  const saved = moveSaved(page)
  await page.mouse.click(60, 420)
  await saved
  const at = await pinTip(page)
  expect(Math.hypot(at.x - 60, at.y - 420)).toBeLessThanOrEqual(3)
})
