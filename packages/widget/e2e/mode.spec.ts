import { expect, type Locator, type Page, test } from '@playwright/test'
import { commentButton, openWithReview, PROJECT_KEY, stet } from './helpers'

const outline = (page: Page) => stet(page).locator('.outline')
const label = (page: Page) => stet(page).locator('.label')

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
  await expect(page.locator('stet-root')).toHaveCount(0)
  expect(requests.some((u) => u.includes('/widget.js') || u.includes('/v1/'))).toBe(false)
})

test('review link turns comments on and cleans the url', async ({ page }) => {
  await openWithReview(page, 'basic.html?tab=2')
  await expect(commentButton(page)).toBeVisible()
  expect(page.url()).toBe('http://localhost:4173/basic.html?tab=2')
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
})

test('data-stet-shortcut="off" disables the shortcut but the button works', async ({ page }) => {
  await openWithReview(page, 'shortcut-off.html')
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
      document.addEventListener(type, (e) => {
        if (e.target !== document.querySelector('stet-root')) seen.push(`document:${type}`)
      })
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
  expect(await stet(page).evaluate((host) => host.shadowRoot?.innerHTML ?? '')).not.toMatch(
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

test('hostile page styles do not affect the widget', async ({ page }) => {
  await openWithReview(page, 'hostile.html')
  const button = commentButton(page)
  await expect(button).toBeVisible()
  const pill = await boxOf(stet(page).getByRole('toolbar', { name: 'Stet' }))
  expect(pill.height).toBe(40)
  expect(
    await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight - 36)?.tagName),
  ).toBe('STET-ROOT')
})

test('the widget changes nothing in the page', async ({ page }) => {
  await page.goto('http://localhost:4173/basic.html')
  const plain = await page.evaluate(() => document.body.outerHTML)
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  await page.mouse.move(200, 200)
  expect(await page.evaluate(() => document.body.outerHTML)).toBe(plain)
})

test('including the loader twice mounts one widget', async ({ page }) => {
  await openWithReview(page, 'twice.html')
  await expect(commentButton(page)).toBeVisible()
  await expect(page.locator('stet-root')).toHaveCount(1)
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
  await stet(page).getByRole('button', { name: 'Comments', exact: true }).click()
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
        'Access-Control-Allow-Headers': 'X-Stet-Key, X-Stet-Review, X-Stet-Device',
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
  await openWithReview(page, 'basic.html')
  await boot
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(`stet:review:${key}`), PROJECT_KEY))
    .toBeNull()
  await expect(page.locator('stet-root')).toHaveCount(0)
})

test('any other boot failure shows an error line', async ({ page }) => {
  await fulfillBoot(page, 500, { error: 'internal_error' })
  await openWithReview(page, 'basic.html')
  await expect(stet(page).getByRole('status')).toHaveText("Comments couldn't load. Try reloading.")
  expect(
    await page.evaluate((key) => localStorage.getItem(`stet:review:${key}`), PROJECT_KEY),
  ).toBe('e2e-review-code1')
})
