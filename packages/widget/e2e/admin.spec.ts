import { expect, type Page, test } from '@playwright/test'
import { API, adminCode, OWNER, type Reviewer, reviewer } from './helpers'

const LINK = 'https://proto.example/checkout/?review=e2e-review-code1'
const row = (page: Page, name: string) => page.locator('.row', { hasText: name })

async function signIn(page: Page, who: Reviewer) {
  await page.goto(`${API}/admin`)
  await page.getByRole('link', { name: 'Sign in with Google' }).click()
  await page.getByLabel('Email').fill(who.email)
  await page.getByLabel('Name').fill(who.name)
  await page.getByRole('button', { name: 'Continue' }).click()
}

async function pressTwice(page: Page, name: string) {
  const box = await page.getByRole('button', { name }).boundingBox()
  if (!box) throw new Error('no button')
  // Slow enough that the browser has sent the first press, which it does not merge with this one.
  await page.mouse.click(box.x + 20, box.y + 20)
  await page.waitForTimeout(200)
  await page.mouse.click(box.x + 20, box.y + 20)
}

test('the host signs in and out', async ({ page }) => {
  await signIn(page, OWNER)
  await expect(page.getByRole('heading', { name: 'Your prototypes' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText("You're signed out.")).toBeVisible()
  await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible()
})

test('anyone else is sent back', async ({ page }) => {
  await signIn(page, reviewer())
  await expect(page.getByText('That Google account does not run this Tack.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Your prototypes' })).toHaveCount(0)
})

test('opens a prototype with its review link', async ({ page, context }) => {
  await context.route('https://proto.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Checkout</h1>' }),
  )
  await signIn(page, OWNER)
  const opened = context.waitForEvent('page')
  await page.getByRole('link', { name: 'Open Admin sample' }).click()
  const prototype = await opened
  await expect(prototype.getByRole('heading', { name: 'Checkout' })).toBeVisible()
  expect(prototype.url()).toBe(LINK)
})

test('copies the review link', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: API })
  }
  await signIn(page, OWNER)
  const copy = row(page, 'Admin sample').getByRole('button', { name: 'Copy link' })
  await copy.click()
  await expect(copy).toHaveAttribute('data-said', 'Copied')
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LINK)
  }
})

test('makes an invite and cancels it', async ({ page, request }) => {
  const name = `Lena ${crypto.randomUUID().slice(0, 8)}`
  await signIn(page, OWNER)
  await page.getByRole('button', { name: 'Invite someone' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Google email').fill('lena@example.com')
  await page.getByRole('button', { name: 'Make invite link' }).click()
  await expect(page.getByRole('heading', { name: `Invite link for ${name}` })).toBeVisible()
  const link = (await page.locator('#link').textContent()) ?? ''
  expect(await (await request.get(link)).text()).toContain(`Hi ${name}`)

  await page.getByRole('link', { name: 'Back to your Tack' }).click()
  await row(page, name).getByRole('button', { name: 'Cancel link' }).click()
  await expect(page.locator('#toast')).toHaveText('That link no longer works.')
  await expect(page).toHaveURL(`${API}/admin`)
  await expect(page.getByRole('status')).toHaveText('That link no longer works.')
  await expect(row(page, name)).toHaveCount(0)
  expect((await request.get(link)).status()).toBe(404)
})

test('fits on a phone with long names and old dates', async ({ page }) => {
  const name = 'x'.repeat(60)
  await page.setViewportSize({ width: 390, height: 844 })
  const width = () => page.evaluate(() => document.documentElement.scrollWidth)
  await signIn(page, OWNER)
  await row(page, 'Admin sample')
    .locator('h3')
    .evaluate((el) => {
      el.textContent = 'x'.repeat(80)
    })
  expect(await width()).toBe(390)

  // A person's row, as the page writes it, with a date from more than 30 days ago.
  const project = await page.evaluate(() => {
    const mini = document.createElement('div')
    mini.className = 'mini'
    mini.innerHTML =
      '<span>Shop redesign</span><small>3 open</small><small>Last comment 26 September 2026</small>'
    document.querySelector('main')?.append(mini)
    return mini.querySelector('span')?.getBoundingClientRect().width ?? 0
  })
  expect(project).toBeGreaterThan(200)

  await page.getByRole('button', { name: 'Invite someone' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Google email').fill('long@example.com')
  await page.getByRole('button', { name: 'Make invite link' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  expect(await width()).toBe(390)
})

test('hides the copy buttons without scripts', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await signIn(page, OWNER)
  const sample = row(page, 'Admin sample')
  await expect(sample.getByRole('link', { name: 'Open Admin sample' })).toBeVisible()
  await expect(sample.locator('button')).toBeHidden()
  await context.close()
})

test('pressing an admin link twice opens the page', async ({ page }, info) => {
  const code = adminCode(
    ['chromium', 'firefox', 'webkit'].indexOf(info.project.name) + 3 * info.retry,
  )
  let presses = 0
  await page.route(`${API}/admin/open/${code}`, async (route) => {
    if (route.request().method() === 'POST') {
      presses++
      await new Promise((done) => setTimeout(done, 500))
    }
    await route.continue()
  })
  await page.goto(`${API}/admin/open/${code}`)
  await pressTwice(page, 'Open your admin page')
  await expect(page.getByRole('heading', { name: 'Your prototypes' })).toBeVisible()
  // A second one would arrive without the first one's cookie, after the link was used up.
  expect(presses).toBe(1)
})

test('pressing an invite or a token link twice still shows the token', async ({ page }) => {
  const name = `Ines ${crypto.randomUUID().slice(0, 8)}`
  let presses = 0
  await page.route(`${API}/invite/*`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    presses++
    // The first press uses the link up before the second one, and its answer comes after it.
    // Chromium leaves Sec-Fetch-Site out of a request made here, and Tack needs it.
    const headers = { ...(await route.request().allHeaders()), 'sec-fetch-site': 'same-origin' }
    const response = await route.fetch({ headers })
    await new Promise((done) => setTimeout(done, 500))
    // The browser has dropped this request if a second press replaced it.
    await route.fulfill({ response }).catch(() => {})
  })
  const token = page.locator('#token')

  await signIn(page, OWNER)
  await page.getByRole('button', { name: 'Invite someone' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Google email').fill('ines@example.com')
  await page.getByRole('button', { name: 'Make invite link' }).click()
  await page.goto((await page.locator('#link').textContent()) ?? '')
  await pressTwice(page, 'Accept invite')
  await expect(page.getByRole('heading', { name: 'Your space is ready' })).toBeVisible()
  await expect(token).toHaveText(/^tackspace_/)
  expect(presses).toBe(1)

  await page.goto(`${API}/admin`)
  await page.getByRole('button', { name: `Manage ${name}` }).click()
  await page.getByRole('button', { name: `New token link for ${name}` }).click()
  await page.goto((await page.locator('#link').textContent()) ?? '')
  await pressTwice(page, 'Get a new token')
  await expect(page.getByRole('heading', { name: 'Your new token is ready' })).toBeVisible()
  await expect(token).toHaveText(/^tackspace_/)
  expect(presses).toBe(2)
})
