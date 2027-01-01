import { type APIRequestContext, expect, type Locator, type Page, test } from '@playwright/test'
import { HIT_SIZE } from '../src/ui/metrics'
import {
  API,
  apiClient,
  commentButton,
  FIXTURES,
  fixtureUrl,
  newProject,
  type Project,
  type Reviewer,
  reviewer,
  signInPage,
  tack,
} from './helpers'

type Person = Reviewer
type Box = { x: number; y: number; width: number; height: number }

const person = reviewer

const composer = (page: Page) => tack(page).getByRole('dialog', { name: 'New comment' })
const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const list = (page: Page) => tack(page).getByRole('dialog', { name: 'Comments' })
const commentsButton = (page: Page) =>
  tack(page).getByRole('button', { name: /^Comments(, \d+ open)?(, \d+ unread)?$/ })
const pinBy = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: `Comment by ${name}` })
const close = (scope: Locator) => scope.getByRole('button', { name: 'Close' })

const GARDEN = '[data-testid="card-garden"]'
const BOOKS = '[data-testid="card-books"]'

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('element has no box')
  return box
}

async function settled(locator: Locator) {
  await locator.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
}

async function openAs(page: Page, project: Project, who: Person | null) {
  await signInPage(page, project, who)
  await page.goto(fixtureUrl('basic.html', project))
  await expect(commentButton(page)).toBeVisible()
}

async function seedThread(
  request: APIRequestContext,
  project: Project,
  who: Person,
  selector = GARDEN,
  body = 'Too tight',
) {
  const res = await apiClient(request, project, who).post('/threads', {
    pageUrl: `${FIXTURES}/basic.html`,
    anchor: { selector, text: '', index: 0, offsetX: 20, offsetY: 50 },
    element: { text: '', values: {}, markup: '' },
    viewport: { width: 390, height: 664 },
    theme: 'light',
    userAgent: 'e2e',
    body,
  })
  expect(res.status()).toBe(201)
  return (await res.json()) as { id: string; comments: { id: string }[] }
}

async function tapCenter(page: Page, locator: Locator) {
  const box = await boxOf(locator)
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
}

async function isSheetAtBottom(page: Page, sheet: Locator) {
  await settled(sheet)
  const box = await boxOf(sheet)
  const viewport = page.viewportSize()
  if (!viewport) throw new Error('no viewport')
  expect(box.x).toBe(0)
  expect(box.width).toBe(viewport.width)
  expect(Math.round(box.y + box.height)).toBe(viewport.height)
  return box
}

async function hitTarget(locator: Locator) {
  const box = await boxOf(locator)
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const r = HIT_SIZE / 2 - 1
  const points = [
    [cx - r, cy],
    [cx + r, cy],
    [cx, cy - r],
    [cx, cy + r],
  ]
  const hits = await locator.evaluate(
    (el, pts) =>
      pts.map(([x, y]) => {
        const root = el.getRootNode() as ShadowRoot
        const hit = root.elementFromPoint(x, y)
        return !!hit && (hit === el || el.contains(hit))
      }),
    points,
  )
  return { hits, box }
}

test('tap to pick, the element stays in view above the composer sheet, the comment saves', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await openAs(page, project, person('Rodrigo'))
  await commentButton(page).tap()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(tack(page).locator('.bar-hint')).toHaveText('Tap anywhere to comment')
  await tapCenter(page, page.locator(BOOKS))
  await expect(composer(page)).toBeVisible()
  await expect(tack(page).locator('.pin.follow, .label')).toHaveCount(0)
  const sheet = await isSheetAtBottom(page, composer(page))
  const picked = await boxOf(tack(page).locator('.pin.draft'))
  expect(picked.y).toBeGreaterThanOrEqual(0)
  expect(picked.y + picked.height).toBeLessThanOrEqual(sheet.y)
  await tack(page).getByRole('textbox', { name: 'Comment', exact: true }).tap()
  await page.keyboard.type('Needs a date')
  const response = page.waitForResponse(
    (r) => r.url() === 'http://localhost:8787/v1/threads' && r.request().method() === 'POST',
  )
  await tack(page).getByRole('button', { name: 'Post' }).tap()
  const res = await response
  expect(res.status()).toBe(201)
  const saved = (await res.json()) as { viewport: { width: number }; size: string }
  expect(saved.viewport.width).toBe(390)
  expect(saved.size).toBe('phone')
  await expect(pinBy(page, 'Rodrigo')).toBeVisible()
  await expect(card(page)).toBeVisible()
  await close(card(page)).tap()
  await commentsButton(page).tap()
  await expect(list(page).locator('.row-size')).toHaveText('phone')
})

async function draftIsOn(page: Page, selector: string) {
  const pin = await boxOf(tack(page).locator('.pin.draft'))
  const el = await boxOf(page.locator(selector))
  const point = { x: pin.x, y: pin.y + pin.height }
  return (
    point.x >= el.x && point.x <= el.x + el.width && point.y >= el.y && point.y <= el.y + el.height
  )
}

test('a tap on empty space low on the screen keeps the pin above the composer sheet', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  await commentButton(page).tap()
  const y = (page.viewportSize()?.height ?? 0) - 130
  await page.touchscreen.tap(3, y)
  await expect(composer(page)).toBeVisible()
  const sheet = await isSheetAtBottom(page, composer(page))
  const pin = await boxOf(tack(page).locator('.pin.draft'))
  expect(pin.y).toBeGreaterThanOrEqual(0)
  expect(pin.y + pin.height).toBeLessThanOrEqual(sheet.y)
})

test('a second tap moves an empty composer, and leaves one with text alone', async ({ page }) => {
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  await commentButton(page).tap()
  await tapCenter(page, page.locator(BOOKS))
  await expect(composer(page)).toBeVisible()
  const counter = await page.locator('#counter').textContent()
  await tapCenter(page, page.locator('h1'))
  await expect.poll(() => draftIsOn(page, 'h1')).toBe(true)
  const field = tack(page).getByRole('textbox', { name: 'Comment', exact: true })
  await field.tap()
  await page.keyboard.type('Warmer title')
  const button = page.locator('#counter-button')
  await button.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await tapCenter(page, button)
  await expect(composer(page)).toBeVisible()
  await expect(field).toHaveValue('Warmer title')
  await expect.poll(() => draftIsOn(page, 'h1')).toBe(true)
  expect(Number(await page.locator('#counter').textContent())).toBe(Number(counter) + 1)
})

test('a drag scrolls the page in comment mode and selects nothing', async ({ page }) => {
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  await commentButton(page).tap()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  const client = await page.context().newCDPSession(page)
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 200, y: 500 }],
  })
  for (let i = 1; i <= 10; i++) {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: 200, y: 500 - i * 30 }],
    })
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100)
  await page.waitForTimeout(300)
  await expect(composer(page)).toHaveCount(0)
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
})

test('pins and toolbar buttons have a 44 px hit area on touch, without growing', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'))
  await openAs(page, project, person('Ann'))
  await page.reload()
  const pin = pinBy(page, 'Ben')
  await expect(pin).toBeVisible()
  const pinHit = await hitTarget(pin)
  expect(pinHit.hits).toEqual([true, true, true, true])
  expect(pinHit.box.width).toBe(28)
  const garden = await boxOf(page.locator(GARDEN))
  expect(Math.abs(pinHit.box.x - (garden.x + garden.width * 0.2))).toBeLessThanOrEqual(1)
  expect(
    Math.abs(pinHit.box.y + pinHit.box.height - (garden.y + garden.height / 2)),
  ).toBeLessThanOrEqual(1)
  for (const button of [commentButton(page), commentsButton(page)]) {
    const hit = await hitTarget(button)
    expect(hit.hits).toEqual([true, true, true, true])
    expect(hit.box.height).toBe(32)
  }
})

test('open a thread from its pin as a sheet, then reply, react and resolve by tap', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'))
  await openAs(page, project, person('Ann'))
  await pinBy(page, 'Ben').tap()
  await expect(card(page)).toBeVisible()
  const sheet = await isSheetAtBottom(page, card(page))
  const garden = await boxOf(page.locator(GARDEN))
  expect(garden.y + garden.height).toBeLessThanOrEqual(sheet.y)
  await expect(card(page).getByRole('tooltip')).toHaveCount(0)

  const tools = card(page).locator('.comment-tools')
  await expect(tools).toHaveCSS('opacity', '1')
  for (const name of ['Add reaction', 'Resolve', 'Close']) {
    const hit = await hitTarget(card(page).getByRole('button', { name, exact: true }))
    expect(hit.hits, name).toEqual([true, true, true, true])
  }

  await card(page).getByRole('textbox', { name: 'Reply' }).tap()
  await page.keyboard.type('On it')
  const send = card(page).getByRole('button', { name: 'Send' })
  // It pops in, and has its full size after that.
  await expect.poll(async () => (await boxOf(send)).width).toBe(30)
  expect((await hitTarget(send)).hits).toEqual([true, true, true, true])
  await send.tap()
  await expect(card(page).locator('article.comment')).toHaveCount(2)

  await card(page).getByRole('button', { name: 'Add reaction' }).first().tap()
  await card(page).getByRole('button', { name: '👍', exact: true }).tap()
  const chip = card(page).getByRole('button', { name: '👍 1, you reacted' })
  await expect(chip).toBeVisible()
  expect((await hitTarget(chip)).hits).toEqual([true, true, true, true])
  await expect(card(page).getByRole('tooltip')).toHaveCount(0)

  await card(page).getByRole('button', { name: 'Resolve' }).tap()
  await expect(card(page)).toHaveCount(0)
  await expect(pinBy(page, 'Ben')).toHaveCount(0)
})

test('the list is a sheet, rows are 44 px tall, and a row tap opens the thread', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), BOOKS, 'Needs a date')
  await openAs(page, project, person('Ann'))
  await commentsButton(page).tap()
  await isSheetAtBottom(page, list(page))
  const row = list(page).getByRole('button', { name: /^Ben,/ })
  expect((await boxOf(row)).height).toBeGreaterThanOrEqual(44)
  expect((await hitTarget(close(list(page)))).hits).toEqual([true, true, true, true])
  await row.tap()
  await expect(list(page)).toHaveCount(0)
  await expect(card(page)).toBeVisible()
  await isSheetAtBottom(page, card(page))
  await expect(card(page).locator('article.comment')).toHaveText(/Needs a date/)
})

test('closing a thread and opening the list keeps the reply', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'))
  await openAs(page, project, person('Ann'))
  await pinBy(page, 'Ben').tap()
  const reply = card(page).getByRole('textbox', { name: 'Reply' })
  await reply.fill('Half a thought')

  await close(card(page)).tap()
  await commentsButton(page).tap()
  await expect(card(page)).toHaveCount(0)
  await isSheetAtBottom(page, list(page))

  await list(page).getByRole('button', { name: /^Ben,/ }).tap()
  await expect(list(page)).toHaveCount(0)
  await expect(reply).toHaveValue('Half a thought')
})

test('the thread and list sheets close with Close, the composer sheet has Cancel and Post', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'))
  await openAs(page, project, person('Ann'))

  await commentsButton(page).tap()
  await close(list(page)).tap()
  await expect(list(page)).toHaveCount(0)

  await pinBy(page, 'Ben').tap()
  await close(card(page)).tap()
  await expect(card(page)).toHaveCount(0)

  await commentButton(page).tap()
  await tapCenter(page, page.locator(BOOKS))
  await expect(composer(page)).toBeVisible()
  await expect(close(composer(page))).toHaveCount(0)
  await expect(composer(page).getByRole('button', { name: 'Post' })).toBeVisible()
  await composer(page).getByRole('button', { name: 'Cancel' }).tap()
  await expect(composer(page)).toHaveCount(0)
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
})

test('a faded cluster tapped with Resolved selected opens docked in the list sheet', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ben = person('Ben')
  const cat = person('Cat')
  for (const [who, body] of [
    [ben, 'First resolved'],
    [cat, 'Second resolved'],
  ] as const) {
    const thread = await seedThread(page.request, project, who, GARDEN, body)
    const res = await apiClient(page.request, project, who).post(
      `/threads/${thread.id}/resolve`,
      {},
    )
    expect(res.status()).toBe(200)
  }
  await openAs(page, project, person('Ann'))
  await commentsButton(page).tap()
  await list(page).getByRole('radio', { name: 'Resolved' }).tap()
  await list(page).getByRole('button', { name: 'Make smaller' }).tap()
  await settled(list(page))
  const cluster = tack(page).getByRole('button', { name: '2 comments' })
  await expect(cluster).toBeVisible()
  await page.evaluate(() => scrollTo(0, 0))
  await cluster.tap()
  await expect(list(page)).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  await expect(list(page).locator('.thread-row')).toHaveCount(2)
  await list(page).locator('.thread-row').first().tap()
  await expect(list(page).getByRole('button', { name: 'Reopen' })).toBeVisible()
  await list(page).getByRole('button', { name: 'Back' }).tap()
  await expect(list(page).getByRole('radiogroup', { name: 'Status' })).toBeVisible()
})

test('a faded pin tapped with Resolved selected opens docked in the list sheet', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ben = person('Ben')
  const thread = await seedThread(page.request, project, ben)
  const res = await apiClient(page.request, project, ben).post(`/threads/${thread.id}/resolve`, {})
  expect(res.status()).toBe(200)
  await openAs(page, project, person('Ann'))
  await commentsButton(page).tap()
  await list(page).getByRole('radio', { name: 'Resolved' }).tap()
  await list(page).getByRole('button', { name: 'Make smaller' }).tap()
  await settled(list(page))
  const faded = tack(page).locator('.pin.resolved')
  await expect(faded).toHaveCount(1)
  await page.evaluate(() => scrollTo(0, 0))
  await faded.tap()
  await expect(list(page)).toBeVisible()
  await expect(list(page).getByRole('button', { name: 'Reopen' })).toBeVisible()
  await expect(list(page).locator('article.comment')).toHaveText(/Too tight/)
  await expect(card(page)).toHaveCount(0)
})

test('fields use a 16 px font and no tooltip appears on tap', async ({ page }) => {
  const project = await newProject(page.request)
  await openAs(page, project, null)
  await commentsButton(page).tap()
  await list(page).getByRole('button', { name: 'Search comments' }).tap()
  const search = list(page).getByRole('textbox', { name: 'Search comments' })
  await expect(search).toBeFocused()
  await expect(search).toHaveCSS('font-size', '16px')
  await list(page).getByRole('button', { name: 'Cancel' }).tap()
  await close(list(page)).tap()
  await commentButton(page).tap()
  await expect(tack(page).getByRole('tooltip')).toHaveCount(0)
  await page.waitForTimeout(600)
  await expect(tack(page).locator('.tooltip:not([hidden])')).toHaveCount(0)
  await tapCenter(page, page.locator(GARDEN))
  for (const name of ['Comment']) {
    await expect(tack(page).getByRole('textbox', { name, exact: true })).toHaveCSS(
      'font-size',
      '16px',
    )
  }
})

test('a sheet with a focused field stays above the on-screen keyboard', async ({ page }) => {
  await page.addInitScript(() => {
    const view = new EventTarget() as EventTarget & Record<string, number>
    Object.assign(view, {
      width: innerWidth,
      height: innerHeight,
      offsetTop: 0,
      offsetLeft: 0,
      pageTop: 0,
      pageLeft: 0,
      scale: 1,
    })
    Object.defineProperty(window, 'visualViewport', { value: view, configurable: true })
    ;(window as unknown as { __view: typeof view }).__view = view
  })
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  await commentButton(page).tap()
  await tapCenter(page, page.locator(BOOKS))
  const field = tack(page).getByRole('textbox', { name: 'Comment', exact: true })
  await field.tap()
  await isSheetAtBottom(page, composer(page))
  const keyboardTop = await page.evaluate(() => {
    const view = (window as unknown as { __view: EventTarget & Record<string, number> }).__view
    view.height = Math.round(innerHeight * 0.55)
    view.offsetTop = 0
    view.dispatchEvent(new Event('resize'))
    return view.height
  })
  await expect
    .poll(async () => {
      const box = await boxOf(composer(page))
      return Math.round(box.y + box.height)
    })
    .toBe(keyboardTop)
  const box = await boxOf(composer(page))
  expect(box.y).toBeGreaterThanOrEqual(0)
  await expect(field).toBeFocused()
  await expect(field).toBeInViewport()

  const scrolled = await page.evaluate(() => {
    const view = (window as unknown as { __view: EventTarget & Record<string, number> }).__view
    view.offsetTop = 100
    view.dispatchEvent(new Event('scroll'))
    return view.offsetTop + view.height
  })
  await expect
    .poll(async () => {
      const b = await boxOf(composer(page))
      return Math.round(b.y + b.height)
    })
    .toBe(scrolled)

  await page.evaluate(() => {
    const view = (window as unknown as { __view: EventTarget & Record<string, number> }).__view
    view.height = innerHeight
    view.offsetTop = 0
    view.dispatchEvent(new Event('resize'))
  })
  await isSheetAtBottom(page, composer(page))
})

test('a pin can be dragged with a finger', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'))
  await openAs(page, project, person('Ann'))
  const pin = pinBy(page, 'Ben')
  const from = await boxOf(pin)
  const target = await boxOf(page.locator(BOOKS))
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 }
  const end = { x: target.x + 80, y: target.y + 30 }
  const client = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/position') && r.request().method() === 'PATCH',
  )
  await send('touchStart', start)
  for (let i = 1; i <= 8; i++) {
    await send('touchMove', {
      x: start.x + ((end.x - start.x) * i) / 8,
      y: start.y + ((end.y - start.y) * i) / 8,
    })
  }
  await send('touchEnd')
  expect((await saved).status()).toBe(200)
  await expect(card(page)).toHaveCount(0)
  const after = await boxOf(pin)
  expect(Math.abs(after.x + after.width / 2 - end.x)).toBeLessThanOrEqual(3)
  expect(Math.abs(after.y + after.height / 2 - end.y)).toBeLessThanOrEqual(3)
})

/** A slow drag with a finger, from the middle of the handle. */
async function dragGrip(page: Page, sheet: Locator, by: number, steps = 12) {
  await settled(sheet)
  const box = await boxOf(sheet.locator('.sheet-grip'))
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: string, at?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: at === undefined ? [] : [{ x, y: at }],
    })
  await touch('touchStart', y)
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', y + (by * i) / steps)
    await page.waitForTimeout(16)
  }
  await page.waitForTimeout(120)
  await touch('touchMove', y + by)
  await touch('touchEnd')
  await cdp.detach()
}

async function longThread(page: Page, project: Project, replies = 14) {
  const ben = person('Ben')
  const thread = await seedThread(page.request, project, ben)
  for (let i = 1; i <= replies; i++) await reply(page, project, ben, thread.id, `Reply ${i}`)
  return thread
}

async function reply(page: Page, project: Project, who: Person, id: string, body: string) {
  const res = await apiClient(page.request, project, who).post(`/threads/${id}/comments`, { body })
  expect(res.status()).toBe(201)
}

test('the handle makes a thread taller, smaller and closes it, and the reply stays', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await longThread(page, project, 5)
  await openAs(page, project, person('Ann'))
  await pinBy(page, 'Ben').tap()
  const sheet = card(page)
  await expect(sheet.locator('article.comment')).toHaveCount(6)
  const half = await isSheetAtBottom(page, sheet)
  expect(half.height).toBeLessThan(664 * 0.6)
  await sheet.getByRole('textbox', { name: 'Reply' }).fill('Half a thought')

  await dragGrip(page, sheet, -220)
  await expect(sheet).toHaveAttribute('data-stop', 'tall')
  const tall = await isSheetAtBottom(page, sheet)
  expect(tall.height).toBe(664 - 40)
  await dragGrip(page, sheet, 220)
  await expect(sheet).toHaveAttribute('data-stop', 'half')
  expect((await isSheetAtBottom(page, sheet)).height).toBe(half.height)
  await dragGrip(page, sheet, 280)
  await expect(sheet).toHaveCount(0)

  await pinBy(page, 'Ben').tap()
  await expect(sheet.getByRole('textbox', { name: 'Reply' })).toHaveValue('Half a thought')
  await sheet.getByRole('button', { name: 'Make taller' }).tap()
  await expect(sheet.getByRole('button', { name: 'Make smaller' })).toBeVisible()
})

test('a drag that starts on a header button moves the sheet and does not press it', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await longThread(page, project, 5)
  await openAs(page, project, person('Ann'))
  await pinBy(page, 'Ben').tap()
  await settled(card(page))
  const box = await boxOf(close(card(page)))
  const cdp = await page.context().newCDPSession(page)
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y - i * 22 }],
    })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(card(page)).toHaveAttribute('data-stop', 'tall')
})

test('a very long thread opens tall, and a height you pick stays for the next one', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await longThread(page, project)
  await seedThread(page.request, project, person('Cat'), BOOKS, 'Needs a date')
  await openAs(page, project, person('Ann'))
  await pinBy(page, 'Cat').tap()
  const next = card(page).getByRole('button', { name: 'Next comment' })
  await expect(card(page)).toHaveAttribute('data-stop', 'half')
  await next.tap()
  await expect(card(page)).toHaveAttribute('data-stop', 'tall')
  expect((await isSheetAtBottom(page, card(page))).height).toBe(664 - 40)
  await next.tap()
  await expect(card(page).locator('article.comment')).toHaveText(/Needs a date/)
  await expect(card(page)).toHaveAttribute('data-stop', 'half')

  await next.tap()
  await card(page).getByRole('button', { name: 'Make smaller' }).tap()
  await next.tap()
  await next.tap()
  await expect(card(page).locator('article.comment')).toHaveCount(15)
  await expect(card(page)).toHaveAttribute('data-stop', 'half')
})

test('a new comment with text springs back from a swipe, an empty one closes', async ({ page }) => {
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  await commentButton(page).tap()
  await tapCenter(page, page.locator(BOOKS))
  const field = tack(page).getByRole('textbox', { name: 'Comment', exact: true })
  await field.fill('Needs a date')
  await dragGrip(page, composer(page), 160)
  await isSheetAtBottom(page, composer(page))
  await expect(field).toHaveValue('Needs a date')
  await field.fill('')
  await dragGrip(page, composer(page), 160)
  await expect(composer(page)).toHaveCount(0)
  await expect(commentButton(page)).toBeVisible()
})

test('no pin covers a sheet, and the toolbar is away while one is open', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'))
  await openAs(page, project, person('Ann'))
  await pinBy(page, 'Ben').tap()
  await settled(card(page))
  await expect(commentButton(page)).toHaveCount(0)
  await page.evaluate(() => {
    document.body.style.paddingTop = '330px'
    dispatchEvent(new Event('resize'))
  })
  const top = (await boxOf(card(page))).y
  await expect.poll(async () => (await boxOf(tack(page).locator('.pin'))).y).toBeGreaterThan(top)
  const pin = await boxOf(tack(page).locator('.pin'))
  const hit = await card(page).evaluate(
    (el, [x, y]) => el.contains((el.getRootNode() as ShadowRoot).elementFromPoint(x, y)),
    [pin.x + pin.width / 2, pin.y + pin.height / 2],
  )
  expect(hit).toBe(true)
  await close(card(page)).tap()
  await expect(commentButton(page)).toBeVisible()
})

test('a long thread opens at the first comment, and only your own reply moves it', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const thread = await longThread(page, project)
  await openAs(page, project, person('Ann'))
  const scroller = card(page).locator('.thread-scroll')
  const top = () => scroller.evaluate((el) => el.scrollTop)
  await pinBy(page, 'Ben').tap()
  await expect(card(page).locator('article.comment')).toHaveCount(15)
  await settled(card(page))
  expect(await top()).toBe(0)
  await close(card(page)).tap()

  await reply(page, project, person('Cat'), thread.id, 'News')
  await page.reload()
  await pinBy(page, 'Ben').tap()
  await expect(card(page).locator('article.comment')).toHaveCount(16)
  await settled(card(page))
  expect(await top()).toBe(0)
  await expect(card(page).locator('article.comment').first()).toBeInViewport()
  const fade = () => scroller.evaluate((el) => el.style.getPropertyValue('--tack-scroll-fade'))
  expect(['', '0px']).toContain(await fade())
  await scroller.evaluate((el) => {
    el.scrollTop = 200
  })
  await expect.poll(fade).toBe('24px')
  const fadeEnd = () =>
    scroller.evaluate((el) => el.style.getPropertyValue('--tack-scroll-fade-end'))
  expect(await fadeEnd()).toBe('24px')
  await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await expect.poll(fadeEnd).toBe('0px')

  await card(page).getByRole('textbox', { name: 'Reply' }).fill('On it')
  await card(page).getByRole('button', { name: 'Send' }).tap()
  await expect(card(page).locator('article.comment', { hasText: 'On it' })).toBeInViewport()
  expect(await top()).toBeGreaterThan(0)
})

test('Edit and Delete are behind a button, the smiley is not', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const thread = await seedThread(page.request, project, ann)
  await reply(page, project, person('Ben'), thread.id, 'Agreed')
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').tap()
  const more = card(page).getByRole('button', { name: 'More for this comment' })
  await expect(more).toHaveCount(1)
  await settled(card(page))
  await expect(card(page).getByRole('button', { name: 'Add reaction' })).toHaveCount(2)
  expect((await hitTarget(more)).hits).toEqual([true, true, true, true])
  await more.tap()
  const edit = card(page).getByRole('button', { name: 'Edit', exact: true })
  await expect(edit).toBeVisible()
  await card(page).locator('.comment-body').last().tap()
  await expect(edit).toHaveCount(0)
  await more.tap()
  await card(page).getByRole('button', { name: 'Edit', exact: true }).tap()
  await card(page).getByRole('textbox', { name: 'Edit comment' }).fill('Much too tight')
  await card(page).getByRole('button', { name: 'Save' }).tap()
  await expect(card(page).locator('article.comment').first()).toContainText('Much too tight')
  await more.tap()
  await card(page).getByRole('button', { name: 'Delete', exact: true }).tap()
  await expect(card(page).getByText('Delete this comment?')).toBeVisible()
})

test('the list keeps its search, Only mine and place while a thread is open', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  for (let i = 1; i <= 14; i++) {
    await seedThread(page.request, project, ann, i % 2 ? BOOKS : GARDEN, `Note ${i} of many`)
  }
  await seedThread(page.request, project, person('Ben'), BOOKS, 'Someone else')
  await openAs(page, project, ann)
  await commentsButton(page).tap()
  const rows = list(page).locator('.list-row')
  await expect(rows).toHaveCount(15)
  await list(page).getByRole('button', { name: 'More', exact: true }).tap()
  await expect(list(page).getByRole('button', { name: 'Sign out' })).toBeVisible()
  await list(page).getByRole('switch', { name: 'Only mine' }).tap()
  await expect(rows).toHaveCount(14)
  await list(page).getByRole('button', { name: 'Search comments' }).tap()
  await list(page).getByRole('textbox', { name: 'Search comments' }).fill('many')
  const scroller = list(page).locator('.list-scroll')
  await scroller.evaluate((el) => {
    el.scrollTop = 200
  })
  await expect
    .poll(() => scroller.evaluate((el) => el.style.getPropertyValue('--tack-scroll-fade')))
    .toBe('24px')
  await rows.nth(6).tap()
  await expect(card(page)).toBeVisible()
  await close(card(page)).tap()
  await commentsButton(page).tap()
  await expect(list(page).getByRole('textbox', { name: 'Search comments' })).toHaveValue('many')
  await expect(rows).toHaveCount(14)
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(200)

  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await commentsButton(page).tap()
  await expect(rows).toHaveCount(15)
})

test('the docs menu follows the finger and closes with a swipe', async ({ page }) => {
  await page.goto(`${API}/docs/setup`)
  await page.getByRole('button', { name: /^Docs menu:/ }).tap()
  const sheet = page.getByRole('dialog', { name: 'Docs' })
  await settled(sheet)
  const open = await boxOf(sheet)
  const cdp = await page.context().newCDPSession(page)
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', y = 0) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: 100, y }],
    })
  const pull = async (by: number) => {
    await finger('touchStart', open.y + 30)
    for (let step = 1; step <= 5; step++) {
      await finger('touchMove', open.y + 30 + (by * step) / 5)
      await page.waitForTimeout(50)
    }
  }

  // A short pull goes back.
  await pull(60)
  expect((await boxOf(sheet)).y).toBeGreaterThan(open.y + 40)
  await finger('touchEnd')
  await expect.poll(async () => (await boxOf(sheet)).y).toBe(open.y)

  await pull(220)
  await finger('touchEnd')
  await expect(sheet).toBeHidden()
})
