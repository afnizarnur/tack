import { type ConsoleMessage, expect, type Page, test } from '@playwright/test'
import { API } from './helpers'

// Firefox reports its own request for an icon, and a layout that a test asks for early.
const BROWSER_NOISE = /favicon\.ico|Layout was forced/

const isProblem = (message: ConsoleMessage) =>
  ['error', 'warning'].includes(message.type()) && !BROWSER_NOISE.test(message.text())

test('the docs open at /docs and lead from page to page', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (isProblem(message)) errors.push(message.text())
  })
  const res = await page.goto(`${API}/docs`)
  expect(res?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What brings you here?')
  await expect(page.locator('.opening a').first()).toHaveAttribute(
    'href',
    '/docs#from-nothing-to-a-first-comment',
  )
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
  // A phone gets plain lists instead of the menu that needs scripts.
  await page.setViewportSize({ width: 390, height: 740 })
  await expect(page.locator('.bar')).toBeHidden()
  await page.getByText('All docs').locator('visible=true').click()
  await expect(page.getByRole('link', { name: 'Known limits' })).toBeVisible()
  await context.close()
})

test.describe('the menu on a phone', () => {
  const button = (page: Page) => page.getByRole('button', { name: /^Docs menu:/ })
  const sheet = (page: Page) => page.getByRole('dialog', { name: 'Docs' })

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 740 })
    await page.goto(`${API}/docs/setup`)
  })

  test('the bar stays at the top and says where you are', async ({ page }) => {
    await expect(button(page)).toHaveAccessibleName('Docs menu: All docs')
    await page.locator('#options').evaluate((el) => el.scrollIntoView())
    await expect(button(page)).toHaveAccessibleName('Docs menu: Add Tack to your project Options')
    expect((await page.locator('.bar').boundingBox())?.y).toBe(0)
    await page.evaluate(() => scrollTo(0, 0))
    await expect(button(page)).toHaveAccessibleName('Docs menu: All docs')
  })

  test('the sheet leads to a part of this page and to other pages', async ({ page }) => {
    await button(page).click()
    await expect(sheet(page).getByRole('link', { name: 'Add Tack to your project' })).toBeVisible()
    await sheet(page).getByRole('link', { name: 'Allow the addresses' }).click()
    await expect(sheet(page)).toBeHidden()
    const heading = page.getByRole('heading', { name: 'Allow the addresses' })
    await expect(heading).toBeFocused()
    await expect(button(page)).toHaveAccessibleName(/Allow the addresses$/)
    // It stops below the bar.
    await expect.poll(async () => Math.round((await heading.boundingBox())?.y ?? 0)).toBe(84)

    await button(page).click()
    await expect(sheet(page).locator('[aria-current="true"]')).toHaveText('Allow the addresses')
    await sheet(page).getByRole('link', { name: 'Themes' }).click()
    await expect(page).toHaveURL(`${API}/docs/themes`)
    await page.goBack()
    await expect(sheet(page)).toBeHidden()
  })

  test('Close, Escape, the page behind it and a wide window close the sheet', async ({ page }) => {
    const ways = [
      () => sheet(page).getByRole('button', { name: 'Close' }).click(),
      () => page.keyboard.press('Escape'),
      () => page.mouse.click(195, 20),
    ]
    for (const way of ways) {
      await button(page).click()
      await expect(sheet(page)).toBeVisible()
      await way()
      await expect(sheet(page)).toBeHidden()
      await expect(button(page)).toBeFocused()
    }
    await button(page).click()
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(sheet(page)).toBeHidden()
    await expect(button(page)).toBeHidden()
    await page
      .getByRole('navigation', { name: 'Docs' })
      .getByRole('link', { name: 'Themes' })
      .click()
    await expect(page).toHaveURL(`${API}/docs/themes`)
  })
})

test('each page has a Markdown copy, and pages allow only their own files', async ({ request }) => {
  const copy = await request.get(`${API}/docs/setup.md`)
  expect(copy.headers()['content-type']).toContain('text/markdown')
  expect(await copy.text()).toContain('# Add Tack to your project')
  for (const path of ['/docs', '/docs/setup']) {
    const csp = (await request.get(`${API}${path}`)).headers()['content-security-policy']
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).not.toContain('frame-src')
  }
})

test.describe('the theme picker', () => {
  const sample = (page: Page) => page.frameLocator('.picker iframe')
  const widget = (page: Page) => sample(page).locator('tack-root')
  const theme = (page: Page, name: string) => page.getByRole('radio', { name, exact: true })
  const snippet = (page: Page) => page.locator('main pre code').first()

  let problems: string[] = []

  test.beforeEach(async ({ page }) => {
    problems = []
    page.on('request', (request) => {
      const { origin, pathname } = new URL(request.url())
      if (origin !== API || /^\/(v1|auth)\b/.test(pathname)) problems.push(request.url())
    })
    page.on('pageerror', (error) => problems.push(String(error)))
    page.on('console', (message) => {
      if (isProblem(message)) problems.push(message.text())
    })
  })

  test.afterEach(() => {
    expect(problems).toEqual([])
  })

  test('a pick changes the widget, the sample and the script tag', async ({ page }) => {
    await page.goto(`${API}/docs/themes`)
    await expect(theme(page, 'Paper')).toBeChecked()
    await page.locator('.picker iframe').scrollIntoViewIfNeeded()
    await expect(widget(page)).toHaveAttribute('data-tack-theme', 'paper')
    await expect(widget(page).getByRole('dialog', { name: 'Comment thread' })).toBeVisible()

    await theme(page, 'Console').check()
    await expect(widget(page)).toHaveAttribute('data-tack-theme', 'console')
    await expect(sample(page).locator('html')).toHaveAttribute('data-tack-theme', 'console')
    await expect(snippet(page)).toContainText('data-tack-theme="console" defer></script>')
    await expect(widget(page).getByRole('dialog', { name: 'Comment thread' })).toBeVisible()
    await expect(widget(page).locator('.pin')).toHaveCount(2)
  })

  test('the arrow keys move through the themes and focus stays there', async ({ page }) => {
    await page.goto(`${API}/docs/themes`)
    await page.locator('.picker iframe').scrollIntoViewIfNeeded()
    await expect(widget(page)).toHaveAttribute('data-tack-theme', 'paper')
    await theme(page, 'Paper').focus()
    for (const name of ['Linen', 'Oracle', 'Office']) {
      await page.keyboard.press('ArrowRight')
      await expect(theme(page, name)).toBeFocused()
      await expect(theme(page, name)).toBeChecked()
    }
    await expect(widget(page)).toHaveAttribute('data-tack-theme', 'office')
    await expect(widget(page).getByRole('dialog', { name: 'Comment thread' })).toBeVisible()
    await expect(theme(page, 'Office')).toBeFocused()
    await expect(snippet(page)).toContainText('data-tack-theme="office"')
  })

  test('ink follows the light or dark setting', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(`${API}/docs/themes`)
    await theme(page, 'Ink').check()
    await expect(page.getByText('Tack and Ink follow your light or dark setting.')).toBeVisible()
    const button = sample(page).getByRole('button', { name: 'Save my place' })
    const swatch = page.locator('.swatch[data-tack-theme="ink"]')
    await expect(button).toHaveCSS('background-color', 'rgb(22, 22, 24)')
    await expect(swatch).toHaveCSS('color', 'rgb(22, 22, 24)')
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(button).toHaveCSS('background-color', 'rgb(236, 236, 238)')
    await expect(swatch).toHaveCSS('color', 'rgb(236, 236, 238)')
  })

  test('the tack theme has a button colour, and the script tag shows it', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(`${API}/docs/themes`)
    await expect(theme(page, 'Blue')).toBeHidden()
    await theme(page, 'Tack').check()
    await theme(page, 'Blue').check()
    await expect(snippet(page)).toContainText(
      'data-tack-theme="tack" data-tack-accent="blue" defer></script>',
    )
    const comment = widget(page).getByRole('button', { name: 'Comment', exact: true })
    await expect(comment).toHaveCSS('background-color', 'rgb(11, 85, 224)')
    await theme(page, 'Paper').check()
    await expect(snippet(page)).toContainText('data-tack-theme="paper" defer></script>')
    await expect(theme(page, 'Blue')).toBeHidden()
  })

  test('the widget loads only when the sample is on screen or a theme is picked', async ({
    page,
  }) => {
    const loaded: string[] = []
    page.on('request', (request) => loaded.push(new URL(request.url()).pathname))
    await page.setViewportSize({ width: 390, height: 500 })
    await page.goto(`${API}/docs/themes`, { waitUntil: 'networkidle' })
    expect(loaded).not.toContain('/widget.js')
    await theme(page, 'Taxi').check()
    await expect(widget(page)).toHaveAttribute('data-tack-theme', 'taxi')
    expect(loaded).toContain('/widget.js')
  })

  test('without scripts there is no picker, and the page reads as before', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    await page.goto(`${API}/docs/themes`)
    await expect(page.getByText('tack (the default, also dark)')).toBeVisible()
    await expect(page.locator('.picker')).toBeHidden()
    await expect(snippet(page)).toContainText('data-tack-theme="paper"')
    await context.close()
  })

  test('only the Themes page may hold a frame, and only this site may frame the sample', async ({
    request,
  }) => {
    const policy = async (path: string) =>
      (await request.get(`${API}${path}`)).headers()['content-security-policy']
    const themes = await policy('/docs/themes')
    expect(themes.match(/default-src/g)).toHaveLength(1)
    expect(themes).toContain("frame-src 'self'")
    expect(themes).toContain("frame-ancestors 'none'")
    const framed = await policy('/theme-sample')
    expect(framed.match(/default-src/g)).toHaveLength(1)
    expect(framed).toContain("frame-ancestors 'self'")
    expect(framed).not.toContain('connect-src')
  })
})

test('a press on the pin of the first page shakes it, and the card under it still works', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${API}/docs`)
  await page.waitForTimeout(1000)
  const lean = () =>
    page.locator('.top-pin').evaluate((el) => (el as HTMLElement).style.getPropertyValue('--lean'))
  await page.locator('.pin-head').click()
  await expect.poll(lean).not.toBe('')
  await expect.poll(lean, { timeout: 5000 }).toBe('0.000deg')
  await page.locator('.choices li:last-child a').click()
  await expect(page).not.toHaveURL(/\/docs$/)
})

test('the pin of the first page can be put somewhere else, and its card hangs until it is back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${API}/docs`)
  await page.waitForTimeout(1000)
  const head = page.locator('.pin-head')
  const middle = async () => {
    const box = await head.boundingBox()
    if (!box) throw new Error('the pin has no box')
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const drag = async (x: number, y: number) => {
    const from = await middle()
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + x, from.y + y, { steps: 10 })
    await page.mouse.up()
  }
  const turned = () =>
    page
      .locator('.choices li:last-child')
      .evaluate((el) => Number.parseFloat((el as HTMLElement).style.rotate))
  const home = await middle()

  await drag(-500, -20)
  await expect.poll(turned, { timeout: 8000 }).toBe(3.4)
  expect(Math.abs((await middle()).x - (home.x - 500))).toBeLessThan(3)
  await expect(page).toHaveURL(/\/docs$/)

  await drag(500, 20)
  await expect.poll(turned, { timeout: 8000 }).toBe(0)

  // However far it is pulled, it stays in the coloured part and off the menu.
  await drag(-3000, -3000)
  await page.waitForTimeout(600)
  const [field, menu, pin] = await Promise.all(
    ['.field', 'header', '.pin-head'].map((part) => page.locator(part).first().boundingBox()),
  )
  if (!field || !menu || !pin) throw new Error('a part is missing')
  expect(pin.x + pin.width).toBeGreaterThan(field.x)
  expect(pin.y).toBeGreaterThan(menu.y + menu.height)
})

for (const path of ['/', '/docs']) {
  test(`${path} says how many stars there are, and is fine without a number`, async ({ page }) => {
    let stars: number | null = 1240
    await page.route('**/stars', (route) => route.fulfill({ json: { stars } }))
    await page.goto(`${API}${path}`)
    await expect(page.getByRole('link', { name: 'Star on GitHub 1.2k stars' })).toBeVisible()
    // The last number stays when there is no new one.
    stars = null
    await page.reload()
    await expect(page.getByRole('link', { name: 'Star on GitHub 1.2k stars' })).toBeVisible()
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await expect(page.getByRole('link', { name: 'Star on GitHub', exact: true })).toBeVisible()
  })
}
