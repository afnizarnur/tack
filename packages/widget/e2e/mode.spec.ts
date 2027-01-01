import { expect, type Locator, type Page, test } from '@playwright/test'
import {
  apiClient,
  commentButton,
  newProject,
  openAsSecondPerson,
  openWithReview,
  tack,
} from './helpers'

const follow = (page: Page) => tack(page).locator('.pin.follow')

/** Where the point of a pin is: its bottom left corner. */
async function pointOf(pin: Locator) {
  const box = await boxOf(pin)
  return { x: box.x, y: box.y + box.height }
}

type Sent = { anchor: { selector: string; spot?: { x: number; y: number } }; element: object }

async function post(page: Page, body: string): Promise<Sent> {
  const composer = tack(page).getByRole('dialog', { name: 'New comment' })
  await composer.getByRole('textbox', { name: 'Comment', exact: true }).fill(body)
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/v1/threads'))
  await composer.getByRole('button', { name: 'Post' }).click()
  const request = await sent
  expect((await request.response())?.status()).toBe(201)
  return request.postDataJSON()
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('element has no box')
  return box
}

async function center(page: Page, selector: string) {
  const box = await boxOf(page.locator(selector))
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}

test('plain url loads nothing', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.goto('http://localhost:4173/basic.html')
  await expect(page.locator('tack-root')).toHaveCount(0)
  expect(requests.some((u) => u.includes('/widget.js') || u.includes('/v1/'))).toBe(false)
})

test('review link turns comments on and cleans the url', async ({ page }) => {
  const project = await openWithReview(page, 'basic.html?tab=2')
  await expect(commentButton(page)).toBeVisible()
  expect(page.url()).toBe(`http://localhost:4173/basic.html?tab=2&tack-key=${project.key}`)
  await page.reload()
  await expect(commentButton(page)).toBeVisible()
})

test('c toggles comment mode but not while typing', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  const button = commentButton(page)
  await expect(button).toBeVisible()
  await page.keyboard.press('c')
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await page.locator('#name-input').click()
  await page.keyboard.type('cc')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#name-input')).toHaveValue('cc')
  await page.locator('#editable').click()
  await page.keyboard.type('c')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#editable')).toHaveText('c')
})

test('a handled shortcut does not reach the page, an unhandled one does', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  await page.keyboard.press('x')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => (window as unknown as { __keys: string[] }).__keys)).toEqual([
    'x',
    'Escape',
  ])
})

test('the shortcut is ignored with a modifier held or on key repeat', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  const button = commentButton(page)
  await expect(button).toBeVisible()
  for (const combo of ['Meta+c', 'Control+c', 'Alt+c', 'Shift+C']) {
    await page.keyboard.press(combo)
    await expect(button).toHaveAttribute('aria-pressed', 'false')
  }
  await page.keyboard.down('c')
  await page.keyboard.down('c')
  await page.keyboard.up('c')
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await page.evaluate(() =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', repeat: true, bubbles: true })),
  )
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('c')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
})

test('data-tack-shortcut="off" disables the shortcut but the button works', async ({ page }) => {
  await openWithReview(page, 'basic.html', { shortcut: 'off' })
  const button = commentButton(page)
  await expect(button).toBeVisible()
  await page.keyboard.press('c')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
})

test('clicks in comment mode do not reach the page', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  await page.locator('#counter-button').click({ force: true })
  await expect(page.locator('#counter')).toHaveText('0')
})

test('picking an element leaves comment mode and the page sees no pointer events', async ({
  page,
}) => {
  await openWithReview(page, 'basic.html')
  const button = commentButton(page)
  await expect(button).toBeVisible()
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { __pointer: string[] }).__pointer = seen
    const card = document.querySelector('[data-testid="card-coffee"]')
    for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click', 'contextmenu']) {
      card?.addEventListener(type, () => seen.push(type))
      document.addEventListener(type, () => seen.push(`document:${type}`))
      window.addEventListener(type, () => seen.push(`window:${type}`))
    }
  })
  await page.keyboard.press('c')
  const { x, y } = await center(page, '[data-testid="card-coffee"] h2')
  await page.mouse.click(x, y, { button: 'right' })
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.click(x, y)
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(
    await page.evaluate(() => (window as unknown as { __pointer: string[] }).__pointer),
  ).toEqual([])
})

test('your pin follows the mouse, its point where you click, and says nothing about the element', async ({
  page,
}) => {
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  const heading = await center(page, '[data-testid="card-garden"] h2')
  const books = await center(page, '[data-testid="card-books"]')
  for (const at of [heading, books, { x: 8, y: 300 }]) {
    await page.mouse.move(at.x, at.y)
    await expect(follow(page)).toBeVisible()
    const point = await pointOf(follow(page))
    expect(Math.abs(point.x - at.x)).toBeLessThan(1)
    expect(Math.abs(point.y - at.y)).toBeLessThan(1)
    await expect(follow(page)).toHaveText(/^\S{0,2}$/)
  }
  await page.mouse.move(heading.x, heading.y)
  await page.mouse.click(heading.x, heading.y)
  await expect(follow(page)).toHaveCount(0)
  const draft = tack(page).locator('.pin.draft')
  await draft.evaluate((el) =>
    Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
  )
  const landed = await pointOf(draft)
  expect(Math.abs(landed.x - heading.x)).toBeLessThan(1)
  expect(Math.abs(landed.y - heading.y)).toBeLessThan(1)
  await expect(tack(page).locator('.outline, .target, .label')).toHaveCount(0)
})

test('the mouse cursor is only gone while the pin is there, and comes back over the toolbar', async ({
  page,
}) => {
  await openWithReview(page, 'basic.html')
  const button = commentButton(page)
  await expect(button).toBeVisible()
  const cursor = () =>
    tack(page)
      .locator('.layer')
      .evaluate((el) => getComputedStyle(el).cursor)
  await page.keyboard.press('c')
  if (await follow(page).isHidden()) expect(await cursor()).toBe('default')
  await page.mouse.move(200, 300)
  await expect(follow(page)).toBeVisible()
  expect(await cursor()).toBe('none')
  await button.hover()
  await expect(follow(page)).toBeHidden()
  expect(await cursor()).toBe('default')
})

test('comment mode never shows text from an ignored area', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  const secret = await center(page, '#secret')
  await page.mouse.move(secret.x, secret.y)
  await expect(follow(page)).toBeVisible()
  expect(await tack(page).evaluate((host) => host.shadowRoot?.innerHTML ?? '')).not.toMatch(
    /Secret|4242/,
  )
})

test('a comment on empty space keeps its place on a scrolled page, with no element', async ({
  page,
}) => {
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 200))
  await page.keyboard.press('c')
  await page.mouse.click(8, 300)
  const sent = await post(page, 'More air here')
  expect(sent.anchor).toMatchObject({ selector: '', spot: { y: 500 } })
  expect(sent.element).toEqual({ text: '', values: {}, markup: '' })
  await page.reload()
  const pin = tack(page).getByRole('button', { name: /^Comment by Rodrigo/ })
  await expect(pin).toBeVisible()
  // A lost pin fades after a second. This one is not lost.
  await page.waitForTimeout(1300)
  await expect(tack(page).locator('.pin.faded')).toHaveCount(0)
  const top = await page.evaluate(() => scrollY)
  const point = await pointOf(tack(page).locator('.pin').first())
  expect(Math.abs(point.x - 8)).toBeLessThan(2)
  expect(Math.abs(point.y + top - 500)).toBeLessThan(2)
})

test('a comment inside a page shadow root is pinned to its host', async ({ page }) => {
  await openWithReview(page, 'shadow.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  const inner = await center(page, '#inner')
  await page.mouse.click(inner.x, inner.y)
  expect((await post(page, 'On the panel')).anchor.selector).toBe('#panel')
})

test('the wheel still scrolls the page in comment mode', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  await page.mouse.move(640, 400)
  await page.mouse.wheel(0, 600)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300)
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
})

test('a page that scrolls in script still gets the wheel in comment mode, also over the toolbar', async ({
  page,
}) => {
  await openWithReview(page, 'jsscroll.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  const offset = () => page.evaluate(() => (window as unknown as { __offset: number }).__offset)
  await page.mouse.move(640, 300)
  await page.mouse.wheel(0, 300)
  await expect.poll(offset).toBe(300)
  const bar = await boxOf(tack(page).getByRole('toolbar', { name: 'Tack' }))
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2)
  await page.mouse.wheel(0, 200)
  await expect.poll(offset).toBe(500)
  const track = await page.locator('#track').evaluate((el) => getComputedStyle(el).transform)
  expect(track).toContain('-500')
})

test('printing the page hides the widget', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(commentButton(page)).toBeHidden()
  expect(await tack(page).evaluate((host) => getComputedStyle(host).display)).toBe('none')
  await page.emulateMedia({ media: 'screen' })
  await expect(commentButton(page)).toBeVisible()
})

test('hostile page styles do not affect the widget', async ({ page }) => {
  await openWithReview(page, 'hostile.html')
  const button = commentButton(page)
  await expect(button).toBeVisible()
  const pill = await boxOf(tack(page).getByRole('toolbar', { name: 'Tack' }))
  expect(pill.height).toBe(40)
  const viewport = page.viewportSize()
  if (!viewport) throw new Error('no viewport')
  expect(Math.abs(pill.x + pill.width / 2 - viewport.width / 2)).toBeLessThan(1)
  expect(pill.y + pill.height).toBe(viewport.height - 16)
  expect(
    await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight - 36)?.tagName),
  ).toBe('TACK-ROOT')
})

test('the widget changes nothing in the page', async ({ page }) => {
  const snapshot = () =>
    page.evaluate(() => {
      const copy = document.documentElement.cloneNode(true) as Element
      for (const el of copy.querySelectorAll('tack-root, script[data-tack-review]')) el.remove()
      return copy.outerHTML
    })
  const project = await newProject(page.request)
  await page.goto(`http://localhost:4173/basic.html?tack-key=${project.key}`)
  const plain = await snapshot()
  await openWithReview(page, 'basic.html', { project })
  await expect(commentButton(page)).toBeVisible()
  expect(await snapshot()).toBe(plain)
  await page.keyboard.press('c')
  const card = await center(page, '[data-testid="card-coffee"]')
  await page.mouse.move(card.x, card.y)
  await expect(follow(page)).toBeVisible()
  await page.mouse.click(card.x, card.y)
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
  expect(await snapshot()).toBe(plain)
})

test('including the loader twice mounts one widget', async ({ page }) => {
  await openWithReview(page, 'basic.html', { loaders: 2 })
  await expect(commentButton(page)).toBeVisible()
  expect(await page.locator('script[src="http://localhost:8787/loader.js"]').count()).toBe(2)
  await expect(page.locator('tack-root')).toHaveCount(1)
})

test('the page sees no errors during a full comment cycle', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  await openWithReview(page, 'basic.html')
  const button = commentButton(page)
  await expect(button).toBeVisible()
  await button.click()
  const card = await center(page, '[data-testid="card-books"]')
  await page.mouse.move(card.x, card.y)
  await expect(follow(page)).toBeVisible()
  await page.mouse.click(card.x, card.y)
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await tack(page).getByRole('button', { name: 'Comments', exact: true }).click()
  expect(await page.evaluate(() => (window as unknown as { __errors: string[] }).__errors)).toEqual(
    [],
  )
  expect(pageErrors).toEqual([])
})

async function fulfillBoot(page: Page, status: number, body: unknown) {
  await page.route('http://localhost:8787/v1/boot', (route) =>
    route.fulfill({
      status: route.request().method() === 'OPTIONS' ? 204 : status,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'X-Tack-Key, X-Tack-Review, X-Tack-Device',
        'Content-Type': 'application/json',
      },
      body: route.request().method() === 'OPTIONS' ? '' : JSON.stringify(body),
    }),
  )
}

test('a rejected review code mounts nothing and is forgotten', async ({ page }) => {
  await fulfillBoot(page, 401, { error: 'review_code_required' })
  const boot = page.waitForResponse(
    (r) => r.url() === 'http://localhost:8787/v1/boot' && r.request().method() === 'GET',
  )
  const project = await openWithReview(page, 'basic.html')
  await boot
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(`tack:review:${key}`), project.key))
    .toBeNull()
  await expect(page.locator('tack-root')).toHaveCount(0)
})

test('a paused space mounts nothing and keeps the review code', async ({ page }) => {
  await fulfillBoot(page, 403, { error: 'space_paused' })
  const boot = page.waitForResponse(
    (r) => r.url() === 'http://localhost:8787/v1/boot' && r.request().method() === 'GET',
  )
  const project = await openWithReview(page, 'basic.html')
  await boot
  await page.waitForTimeout(300)
  await expect(page.locator('tack-root')).toHaveCount(0)
  expect(
    await page.evaluate((key) => localStorage.getItem(`tack:review:${key}`), project.key),
  ).toBe(project.reviewCode)
})

test('any other boot failure shows an error line', async ({ page }) => {
  await fulfillBoot(page, 500, { error: 'internal_error' })
  const project = await openWithReview(page, 'basic.html')
  await expect(tack(page).getByRole('status')).toHaveText("Comments couldn't load. Try reloading.")
  expect(
    await page.evaluate((key) => localStorage.getItem(`tack:review:${key}`), project.key),
  ).toBe(project.reviewCode)
})

type PopoverPage = { __clicks: string[]; __toggles: string[] }

const isOpen = (page: Page, id: string) =>
  page.evaluate((id) => document.getElementById(id)?.matches(':popover-open') ?? false, id)

test('a manual page popover opened after mount is pickable and never clicked through', async ({
  page,
}) => {
  await openWithReview(page, 'popover.html')
  const button = commentButton(page)
  await expect(button).toBeVisible()
  await page.evaluate(() => document.getElementById('manual-menu')?.showPopover())
  expect(await isOpen(page, 'manual-menu')).toBe(true)
  await page.keyboard.press('c')
  const item = await center(page, '#manual-rename')
  await page.mouse.move(item.x, item.y)
  await expect(follow(page)).toBeVisible()
  await page.mouse.click(item.x, item.y)
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => (window as unknown as PopoverPage).__clicks)).toEqual([])
  expect(await isOpen(page, 'manual-menu')).toBe(true)
  expect((await post(page, 'Shorter word')).anchor.selector).toBe('#manual-rename')
})

test('an auto page popover is light-dismissed by a comment-mode click but its items never run', async ({
  page,
}) => {
  await openWithReview(page, 'popover.html')
  const button = commentButton(page)
  await expect(button).toBeVisible()
  await page.evaluate(() => document.getElementById('auto-menu')?.showPopover())
  await page.keyboard.press('c')
  expect(await isOpen(page, 'auto-menu')).toBe(true)
  const item = await center(page, '#auto-rename')
  await page.mouse.move(item.x, item.y)
  await expect(follow(page)).toBeVisible()
  await page.mouse.click(item.x, item.y)
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => (window as unknown as PopoverPage).__clicks)).toEqual([])
  expect(await isOpen(page, 'auto-menu')).toBe(false)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as PopoverPage).__toggles))
    .toEqual(['auto-menu:open', 'auto-menu:closed'])
})

const threadInput = {
  pageUrl: 'http://localhost:4173/basic.html',
  anchor: { selector: 'h1', text: 'Ideas for brands', index: 0, offsetX: 50, offsetY: 50 },
  element: { text: 'Ideas for brands', values: {}, markup: '<h1>Ideas for brands</h1>' },
  viewport: { width: 1280, height: 800 },
  theme: 'light',
  userAgent: 'e2e',
  body: 'Only on this project',
}

test('each test project sees only its own threads', async ({ request }) => {
  const [a, b] = await Promise.all([newProject(request), newProject(request)])
  expect(a.key).not.toBe(b.key)
  const created = await apiClient(request, a).post('/threads', threadInput)
  expect(created.status()).toBe(201)
  const onA = await (await apiClient(request, a).get('/threads?status=all')).json()
  const onB = await (await apiClient(request, b).get('/threads?status=all')).json()
  expect(onA.threads).toHaveLength(1)
  expect(onB.threads).toEqual([])
})

test('two people can open the same project', async ({ page, browser }) => {
  const project = await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  const second = await openAsSecondPerson(browser, project, 'basic.html')
  await expect(commentButton(second.page)).toBeVisible()
  const devices = await Promise.all(
    [page, second.page].map((p) => p.evaluate(() => localStorage.getItem('tack:device'))),
  )
  expect(devices[0]).not.toBe(devices[1])
  await second.context.close()
})
