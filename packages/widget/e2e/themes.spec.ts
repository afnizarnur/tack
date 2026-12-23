import { expect, type Page, test } from '@playwright/test'
import { commentButton, type OpenOptions, openWithReview, tack } from './helpers'

const list = (page: Page) => tack(page).getByRole('dialog', { name: 'Comments', exact: true })

const background = (page: Page) => list(page).evaluate((el) => getComputedStyle(el).backgroundColor)

async function open(page: Page, attrs: OpenOptions['attrs'] = {}) {
  await openWithReview(page, 'basic.html', { attrs })
  await expect(commentButton(page)).toBeVisible()
}

async function openList(page: Page, attrs: OpenOptions['attrs'] = {}) {
  await open(page, attrs)
  await tack(page)
    .locator('[data-launcher="comments"]')
    .evaluate((el: HTMLElement) => el.click())
  await expect(list(page)).toBeVisible()
}

test('the page can restyle Tack from its own CSS', async ({ page }) => {
  await openList(page)
  await page.addStyleTag({ content: 'tack-root { --tack-surface: rgb(1, 2, 3) }' })
  await expect.poll(() => background(page)).toBe('rgb(1, 2, 3)')
})

test("the page's own data-theme rules do not reach Tack", async ({ page }) => {
  await openList(page)
  await page.addStyleTag({ content: '[data-theme] { --tack-surface: rgb(255, 0, 0) }' })
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  expect(await background(page)).toBe('rgb(255, 255, 255)')
})

test('Ink follows the system, and the mode lock wins', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await openList(page)
  expect(await background(page)).toBe('rgb(22, 22, 24)')
  await openList(page, { mode: 'light' })
  expect(await background(page)).toBe('rgb(255, 255, 255)')
  await page.emulateMedia({ colorScheme: 'light' })
  await openList(page, { mode: 'dark' })
  expect(await background(page)).toBe('rgb(22, 22, 24)')
})
