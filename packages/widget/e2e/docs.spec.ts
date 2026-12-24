import { expect, test } from '@playwright/test'
import { API } from './helpers'

test('the docs open at /docs and lead from page to page', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  const res = await page.goto(`${API}/docs`)
  expect(res?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Start here')
  await page.getByRole('link', { name: 'Next Add Tack to your project' }).click()
  await expect(page).toHaveURL(`${API}/docs/setup`)
  const current = page.getByRole('navigation', { name: 'Docs' }).locator('[aria-current="page"]')
  await expect(current).toHaveText('Add Tack to your project')
  expect(errors).toEqual([])
})

test('the skip link is first and moves focus to the content', async ({ page }) => {
  await page.goto(`${API}/docs/setup`)
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
})

test('a code block can be copied', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test read the clipboard')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(`${API}/docs/setup`)
  await page.getByRole('button', { name: 'Copy code' }).first().click()
  await expect(page.getByRole('status')).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'claude mcp add --transport http tack',
  )
})

test('every page fits a 360 px window', async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const list = await (await request.get(`${API}/llms.txt`)).text()
  const slugs = [...list.matchAll(/\(\/docs\/([\w-]+)\.md\)/g)].map((match) => match[1])
  expect(slugs.length).toBeGreaterThan(5)
  for (const slug of slugs) {
    await page.goto(`${API}/docs/${slug}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const extra = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement
      return scrollWidth - clientWidth
    })
    expect(extra, slug).toBe(0)
  }
})

test('the docs work without scripts', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(`${API}/docs/setup`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy code' })).toHaveCount(0)
  await context.close()
})

test('each page has a Markdown copy, and pages allow only their own files', async ({ request }) => {
  const copy = await request.get(`${API}/docs/setup.md`)
  expect(copy.headers()['content-type']).toContain('text/markdown')
  expect(await copy.text()).toContain('# Add Tack to your project')
  for (const path of ['/docs', '/docs/setup']) {
    const csp = (await request.get(`${API}${path}`)).headers()['content-security-policy']
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
  }
})
