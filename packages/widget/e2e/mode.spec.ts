import { expect, type Locator, type Page, test } from '@playwright/test'
import {
  apiClient,
  commentButton,
  newProject,
  openAsSecondPerson,
  openWithReview,
  tack,
} from './helpers'

const outline = (page: Page) => tack(page).locator('.outline')
const label = (page: Page) => tack(page).locator('.label')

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

test('hovering outlines the element and labels it with safe text', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  const card = await center(page, '[data-testid="card-garden"]')
  await page.mouse.move(card.box.x + 6, card.box.y + card.box.height - 6)
  await expect(outline(page)).toBeVisible()
  await expect(label(page)).toHaveText('li  Garden kit Seeds and soi…')
  const box = await boxOf(outline(page))
  expect(Math.abs(box.x - card.box.x)).toBeLessThan(2)
  expect(Math.abs(box.y - card.box.y)).toBeLessThan(2)
  expect(Math.abs(box.width - card.box.width)).toBeLessThan(3)
  expect(Math.abs(box.height - card.box.height)).toBeLessThan(3)

  const heading = await center(page, '[data-testid="card-garden"] h2')
  await page.mouse.move(heading.x, heading.y)
  await expect(label(page)).toHaveText('h2  Garden kit')
})

test('the label never shows text from an ignored area', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  const secret = await center(page, '#secret')
  await page.mouse.move(secret.x, secret.y)
  await expect(outline(page)).toBeVisible()
  await expect(label(page)).toHaveText('p')
  const card = await center(page, '[data-testid="card-private"]')
  await page.mouse.move(card.box.x + 6, card.box.y + card.box.height - 6)
  await expect(label(page)).toHaveText('li  Account')
  expect(await tack(page).evaluate((host) => host.shadowRoot?.innerHTML ?? '')).not.toMatch(
    /Secret|4242/,
  )
})

test('html and body are never outlined and clicking them does nothing', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  const button = commentButton(page)
  await expect(button).toBeVisible()
  await page.keyboard.press('c')
  const heading = await center(page, 'h1')
  await page.mouse.move(heading.x, heading.y)
  await expect(outline(page)).toBeVisible()
  await page.mouse.move(8, 300)
  await expect(outline(page)).toHaveCount(0)
  await page.mouse.click(8, 300)
  await expect(button).toHaveAttribute('aria-pressed', 'true')
})

test('hovering inside a page shadow root outlines its host', async ({ page }) => {
  await openWithReview(page, 'shadow.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  const inner = await center(page, '#inner')
  const host = await boxOf(page.locator('#panel'))
  await page.mouse.move(inner.x, inner.y)
  await expect(outline(page)).toBeVisible()
  await expect(label(page)).toHaveText('x-panel')
  const box = await boxOf(outline(page))
  expect(Math.abs(box.x - host.x)).toBeLessThan(2)
  expect(Math.abs(box.width - host.width)).toBeLessThan(3)
  expect(Math.abs(box.height - host.height)).toBeLessThan(3)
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
  await expect(outline(page)).toBeVisible()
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
  await expect(outline(page)).toBeVisible()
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
  await expect(label(page)).toHaveText('button  Rename')
  const box = await boxOf(outline(page))
  expect(Math.abs(box.x - item.box.x)).toBeLessThan(2)
  expect(Math.abs(box.y - item.box.y)).toBeLessThan(2)
  await page.mouse.click(item.x, item.y)
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => (window as unknown as PopoverPage).__clicks)).toEqual([])
  expect(await isOpen(page, 'manual-menu')).toBe(true)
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
  await expect(label(page)).toHaveText('button  Rename')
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
