import { expect, type Page, test } from '@playwright/test'
import type { Look } from '../src/demo/main'
import { commentButton, FIXTURES, tack } from './helpers'

const DEMO = `${FIXTURES}/demo.html`

const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const comments = (page: Page) => card(page).locator('article.comment')
const pins = (page: Page) => tack(page).locator('.pin')
const pinBy = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: `Comment by ${name}` })

let problems: string[] = []

test.beforeEach(async ({ page }) => {
  problems = []
  page.on('request', (request) => {
    const { origin, pathname } = new URL(request.url())
    if (origin !== FIXTURES || /^\/(v1|auth)\b/.test(pathname)) problems.push(request.url())
  })
  page.on('response', (res) => {
    if (res.status() >= 400) problems.push(`${res.status()} ${res.url()}`)
  })
  page.on('requestfailed', (request) => problems.push(`failed ${request.url()}`))
  page.on('pageerror', (error) => problems.push(String(error)))
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) problems.push(message.text())
  })
})

test.afterEach(() => {
  expect(problems).toEqual([])
})

async function open(page: Page, url = DEMO) {
  await page.goto(url)
  await expect(commentButton(page)).toBeVisible()
}

async function post(page: Page, target: string, text: string) {
  await page.keyboard.press('c')
  await expect(tack(page).getByText('Click anywhere to comment')).toBeVisible()
  const box = await page.locator(target).boundingBox()
  if (!box) throw new Error(`${target} has no box`)
  await page.mouse.click(box.x + 40, box.y + 20)
  await page.keyboard.type(text)
  await tack(page).getByRole('button', { name: 'Post' }).click()
  await expect(comments(page)).toHaveCount(1)
}

async function confirmDelete(page: Page) {
  await comments(page).last().hover()
  await comments(page).last().getByRole('button', { name: 'Delete' }).click()
  await card(page).getByRole('button', { name: 'Delete', exact: true }).click()
}

const storedKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage))

const setTheme = (page: Page, look: Look) =>
  page.evaluate((next) => window.tackDemo?.setTheme(next), look)

test('the samples sit on the page and the missing ones are skipped', async ({ page }) => {
  await open(page)
  await expect(tack(page)).toHaveAttribute('data-tack-theme', 'paper')
  await expect(pins(page)).toHaveCount(2)
  await pinBy(page, 'Theo').click()
  await expect(comments(page)).toHaveCount(2)
  await expect(comments(page).first()).toContainText('two columns')
  await expect(card(page)).toHaveCSS('background-color', 'rgb(247, 239, 227)')

  await tack(page).locator('[data-launcher="comments"]').click()
  await tack(page)
    .getByRole('radio', { name: /^Resolved/ })
    .click()
  await expect(tack(page).locator('.list-row')).toHaveCount(1)
  await expect(tack(page).locator('.list-row')).toContainText('hard to read')
})

test('post, reply, react, edit, resolve, reopen and delete, all in the page', async ({ page }) => {
  await open(page)
  await post(page, '#swap-fern', 'Which fern is it?')
  await expect(comments(page)).toContainText('You')

  await card(page).getByRole('textbox', { name: 'Reply' }).fill('A small one')
  await card(page).getByRole('button', { name: 'Send' }).click()
  await expect(comments(page)).toHaveCount(2)

  const reply = comments(page).last()
  await reply.hover()
  await reply.getByRole('button', { name: 'Edit' }).click()
  await card(page).getByRole('textbox', { name: 'Edit comment' }).fill('A tiny one')
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(reply.locator('.comment-body')).toHaveText('A tiny one')

  await confirmDelete(page)
  await expect(comments(page)).toHaveCount(1)

  await card(page).getByRole('button', { name: 'Resolve' }).click()
  await expect(pinBy(page, 'You')).toHaveCount(0)
  await tack(page).locator('[data-launcher="comments"]').click()
  await tack(page)
    .getByRole('radio', { name: /^Resolved/ })
    .click()
  await tack(page).locator('.list-row', { hasText: 'Which fern' }).click()
  await card(page).getByRole('button', { name: 'Reopen' }).click()
  await expect(card(page).getByRole('button', { name: 'Resolve' })).toBeVisible()

  await confirmDelete(page)
  await expect(card(page)).toHaveCount(0)
  await expect(pinBy(page, 'You')).toHaveCount(0)
})

test('a reaction joins the ones already there', async ({ page }) => {
  await open(page)
  await pinBy(page, 'Mira').click()
  const chip = comments(page).first().locator('.chip', { hasText: '👍' })
  await expect(chip).toContainText('1')
  await chip.click()
  await expect(chip).toContainText('2')
  await chip.click()
  await expect(chip).toContainText('1')
})

test('a pin can be dragged somewhere else', async ({ page }) => {
  await open(page)
  const pin = pinBy(page, 'Mira')
  const from = await pin.boundingBox()
  const to = await page.locator('#swap-cactus').boundingBox()
  if (!from || !to) throw new Error('nothing to drag')
  await page.mouse.move(from.x + 14, from.y + 14)
  await page.mouse.down()
  await page.mouse.move(to.x + 100, to.y + 30, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await pin.boundingBox())?.y).toBeGreaterThan(to.y - 30)
  await setTheme(page, { theme: 'ink' })
  await expect.poll(async () => (await pin.boundingBox())?.y).toBeGreaterThan(to.y - 30)
})

test('a reload starts again and storage is left as it was', async ({ page }) => {
  await page.goto(`${FIXTURES}/demo.css`)
  await page.evaluate(() => {
    localStorage.setItem('tack:review:pk_other', 'code')
    localStorage.setItem('tack:session:pk_other', 'session')
  })
  const before = await storedKeys(page)
  await open(page)
  await post(page, '#swap-mint', 'Lovely')
  expect((await storedKeys(page)).filter((key) => !before.includes(key))).toEqual([
    'tack:seen:demo',
  ])
  await open(page)
  await expect(pins(page)).toHaveCount(2)
  await expect(pinBy(page, 'You')).toHaveCount(0)
  await page.goto(`${FIXTURES}/demo.css`)
  expect(await storedKeys(page)).toEqual(before)
})

test('a theme switch keeps the comments and leaves one widget behind', async ({ page }) => {
  await open(page)
  await post(page, '#swap-fern', 'Still here?')
  await setTheme(page, { theme: 'console' })
  await expect(tack(page)).toHaveCount(1)
  await expect(tack(page)).toHaveAttribute('data-tack-theme', 'console')
  await expect(tack(page)).toHaveAttribute('data-tack-pin', 'tag')
  await expect(pins(page)).toHaveCount(3)

  await page.evaluate(() => {
    window.tackDemo?.setTheme({ theme: 'taxi' })
    return window.tackDemo?.setTheme({ theme: 'frost' })
  })
  await expect(tack(page)).toHaveAttribute('data-tack-theme', 'frost')
  await pinBy(page, 'You').click()
  await expect(comments(page)).toContainText('Still here?')
  await page.keyboard.press('Escape')
  await page.keyboard.press('c')
  await expect(tack(page).getByText('Click anywhere to comment')).toBeVisible()
})

test('signing out brings the visitor straight back as You', async ({ page }) => {
  await open(page)
  await post(page, '#swap-fern', 'Mine')
  await page.keyboard.press('Escape')
  await tack(page).locator('[data-launcher="comments"]').click()
  await tack(page).getByRole('button', { name: 'Sign out' }).click()
  await expect(tack(page).getByRole('dialog', { name: 'Comments', exact: true })).toHaveCount(0)
  await pinBy(page, 'You').click()
  await expect(card(page).getByRole('textbox', { name: 'Reply' })).toBeVisible()
})

test('a copied link opens its sample and leaves the address clean', async ({ page }) => {
  await open(page, `${DEMO}?review=demo&tack=sample-2`)
  await expect(comments(page).first()).toContainText('two columns')
  expect(page.url()).toBe(DEMO)
})

test('it works when storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError')
      },
    })
  })
  await open(page)
  await post(page, '#swap-fern', 'No storage')
  await setTheme(page, { theme: 'iris' })
  await expect(pins(page)).toHaveCount(3)
})
