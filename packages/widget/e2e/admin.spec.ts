import { expect, type Page, test } from '@playwright/test'
import { API, OWNER, type Reviewer, reviewer } from './helpers'

const LINK = 'https://proto.example/checkout/?review=e2e-review-code1'
const row = (page: Page, name: string) => page.locator('.row', { hasText: name })

async function signIn(page: Page, who: Reviewer) {
  await page.goto(`${API}/admin`)
  await page.getByRole('link', { name: 'Sign in with Google' }).click()
  await page.getByLabel('Email').fill(who.email)
  await page.getByLabel('Name').fill(who.name)
  await page.getByRole('button', { name: 'Continue' }).click()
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
  await expect(copy).toHaveText('Copied')
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LINK)
  }
})

test('makes an invite and cancels it', async ({ page, request }) => {
  const name = `Lena ${crypto.randomUUID().slice(0, 8)}`
  await signIn(page, OWNER)
  await page.getByText('Invite someone').click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Google email').fill('lena@example.com')
  await page.getByRole('button', { name: 'Make invite link' }).click()
  await expect(page.getByRole('heading', { name: `Invite link for ${name}` })).toBeVisible()
  const link = (await page.locator('#link').textContent()) ?? ''
  expect(await (await request.get(link)).text()).toContain(`Hi ${name}`)

  await page.getByRole('link', { name: 'Back to your Tack' }).click()
  await row(page, name).getByRole('button', { name: 'Cancel link' }).click()
  await expect(page.getByText('That link no longer works.')).toBeVisible()
  await expect(row(page, name)).toHaveCount(0)
  expect((await request.get(link)).status()).toBe(404)
})

test('a very long name fits on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, OWNER)
  await row(page, 'Admin sample')
    .locator('h2')
    .evaluate((el) => {
      el.textContent = 'x'.repeat(80)
    })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
