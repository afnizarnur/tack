import { expect, test } from '@playwright/test'
import { API } from './helpers'

test('the home page says what Tack is and links to the privacy page', async ({ page }) => {
  const res = await page.goto(`${API}/`)
  expect(res?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tack')
  await page.getByRole('link', { name: 'Privacy' }).click()
  await expect(page).toHaveURL(`${API}/privacy`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy')
  await expect(page.getByText('has not added their details yet').first()).toBeVisible()
  await expect(page.locator('.pin')).toHaveCSS('width', '32px')
})

test('the pages cannot be framed and run no scripts', async ({ request }) => {
  for (const path of ['/', '/privacy']) {
    const csp = (await request.get(`${API}${path}`)).headers()['content-security-policy']
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
  }
})
