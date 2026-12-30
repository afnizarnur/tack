import { expect, type Page, test } from '@playwright/test'
import { API, FIXTURES, tack } from './helpers'

const HOME = `${API}/`
const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const says = (page: Page, text: string) => expect(card(page).first()).toContainText(text)
const pins = (page: Page) => tack(page).locator('.pin')

const showPart = (page: Page, id: string) =>
  page.evaluate((part) => {
    const el = document.getElementById(part)
    if (el) scrollBy(0, el.getBoundingClientRect().top - innerHeight * 0.4)
  }, id)

test.describe('the home page', () => {
  let problems: string[] = []

  test.beforeEach(async ({ page }) => {
    problems = []
    page.on('request', (request) => {
      const { origin, pathname } = new URL(request.url())
      if (origin !== API || /^\/(v1|auth)\b/.test(pathname)) problems.push(request.url())
    })
    page.on('response', (res) => {
      if (res.status() >= 400) problems.push(`${res.status()} ${res.url()}`)
    })
    page.on('requestfailed', (request) => problems.push(`failed ${request.url()}`))
    page.on('pageerror', (error) => problems.push(String(error)))
    page.on('console', (message) => {
      const fromTest = message.text().includes('debugger eval code')
      if (['error', 'warning'].includes(message.type()) && !fromTest) problems.push(message.text())
    })
  })

  test.afterEach(() => {
    expect(problems).toEqual([])
  })

  test('says what Tack is and links on', async ({ page }) => {
    await page.goto(HOME)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Comment on the prototype itself',
    )
    await expect(page.getByRole('heading', { level: 2 })).toHaveText([
      'One script tag',
      'Click the thing you mean',
      'Your assistant takes it from there',
      'Pick your pin',
      'Run your own Tack',
      'Before you start',
    ])
    const hrefs = await page
      .locator('a')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
    for (const wanted of [
      '/docs',
      '/docs/setup',
      '/docs/assistant',
      '/docs/themes',
      '/docs/self-hosting',
      '/docs/known-limits',
      'https://github.com/afnizarnur/tack',
      '/privacy',
    ]) {
      expect(hrefs).toContain(wanted)
    }
    for (const href of hrefs.filter((h) => h.startsWith('#'))) {
      await expect(page.locator(href)).toHaveCount(1)
    }
    await expect(pins(page)).toHaveCount(8)
  })

  test('the button starts a comment, and it posts', async ({ page }) => {
    await page.goto(HOME)
    await page.getByRole('button', { name: 'Leave a comment' }).click()
    await expect(tack(page).getByText('Click anything to comment')).toBeVisible()
    const box = await page.locator('.lede').boundingBox()
    if (!box) throw new Error('no lede')
    await page.mouse.click(box.x + 60, box.y + 12)
    await page.keyboard.type('Does this work?')
    await tack(page).getByRole('button', { name: 'Post' }).click()
    await says(page, 'Does this work?')
    await expect(pins(page)).toHaveCount(9)
    await showPart(page, 'tag-file')
    await page.waitForTimeout(500)
    await says(page, 'Does this work?')
  })

  test('one thread opens on the prototype, without focus or a scroll', async ({ page }) => {
    await page.goto(HOME)
    await says(page, 'The total jumps')
    expect(await page.evaluate(() => [scrollY, document.activeElement?.localName])).toEqual([
      0,
      'body',
    ])
    await expect(
      tack(page).getByRole('button', { name: /^Comments, 8 open/ }),
    ).toHaveAccessibleName('Comments, 8 open, 7 unread')
    await page.keyboard.press('Escape')
    await expect(card(page)).toHaveCount(0)
    expect(await page.evaluate(() => document.activeElement?.localName)).toBe('body')
    await showPart(page, 'tag-file')
    await page.waitForTimeout(300)
    await expect(card(page)).toHaveCount(0)
  })

  test('that thread waits until the prototype is on screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 })
    await page.goto(HOME)
    await expect(pins(page)).toHaveCount(8)
    await page.waitForTimeout(300)
    await expect(card(page)).toHaveCount(0)
    await showPart(page, 'shipping')
    await says(page, 'The total jumps')
  })

  test('it opens when the styles arrive late', async ({ page }) => {
    await page.route('**/landing.css', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400))
      await route.continue()
    })
    await page.goto(HOME)
    await says(page, 'The total jumps')
  })

  test('a pin colours the page and the comments, and is still there next time', async ({
    page,
  }) => {
    const field = () =>
      page.locator('.hero').evaluate((el) => {
        const parent = el.parentElement as HTMLElement
        return getComputedStyle(parent).getPropertyValue('--field').trim()
      })
    const button = tack(page).getByRole('button', { name: 'Comment', exact: true })
    await page.goto(HOME)
    expect(await field()).toBe('#ffc4d2')
    await expect(button).toHaveCSS('background-color', 'rgb(207, 30, 11)')

    await page.getByRole('radio', { name: 'Blue' }).check()
    expect(await field()).toBe('#c3d9ff')
    await expect(page.getByText('data-tack-accent="blue"')).toBeVisible()
    await expect(button).toHaveCSS('background-color', 'rgb(11, 85, 224)')

    await page.reload()
    expect(await field()).toBe('#c3d9ff')
    await expect(page.getByRole('radio', { name: 'Blue' })).toBeChecked()
    await expect(button).toHaveCSS('background-color', 'rgb(11, 85, 224)')

    await page.getByRole('radio', { name: 'White' }).check()
    await expect(page.getByText('data-tack-accent="red"')).toBeVisible()
    await expect(button).toHaveCSS('background-color', 'rgb(207, 30, 11)')
  })

  for (const [why, setUp] of [
    ['a narrow window', (page: Page) => page.setViewportSize({ width: 1099, height: 800 })],
    ['reduced motion', (page: Page) => page.emulateMedia({ reducedMotion: 'reduce' })],
  ] as const) {
    test(`no thread opens by itself with ${why}`, async ({ page }) => {
      await setUp(page)
      await page.goto(HOME)
      await expect(pins(page)).toHaveCount(8)
      await showPart(page, 'tag-file')
      await page.waitForTimeout(500)
      await expect(card(page)).toHaveCount(0)
    })
  }

  test('pins cover no text, and nothing is wider than the window', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const width of [360, 390, 768, 1100, 1600]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(HOME)
      await expect(pins(page)).toHaveCount(8)
      const height = await page.evaluate(() => document.documentElement.scrollHeight)
      await page.setViewportSize({ width, height })
      await expect.poll(() => page.evaluate(covered), `${width} wide`).toEqual([])
    }
  })
})

function covered(): string[] {
  const found: string[] = []
  if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways')
  const root = document.querySelector('tack-root')?.shadowRoot
  const spots = [...(root?.querySelectorAll('.pin') ?? [])].map((el) => el.getBoundingClientRect())
  if (spots.some((spot) => spot.left < 0 || spot.right > innerWidth)) found.push('a pin is cut off')
  const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (words.nextNode()) {
    const node = words.currentNode as Text
    if (node.parentElement?.closest('script, noscript, .unseen, .skip, .scene')) continue
    for (const { index, 0: word } of node.data.matchAll(/\S+/g)) {
      const range = document.createRange()
      range.setStart(node, index)
      range.setEnd(node, index + word.length)
      for (const box of range.getClientRects()) {
        // A line's box is taller than its letters.
        const top = box.top + box.height * 0.15
        const bottom = box.bottom - box.height * 0.1
        const hit = spots.some(
          (s) => s.left < box.right && s.right > box.left && s.top < bottom && s.bottom > top,
        )
        if (hit) found.push(word)
      }
    }
  }
  return found
}

test('leads to the privacy page', async ({ page }) => {
  await page.goto(HOME)
  await page.getByRole('link', { name: 'Privacy' }).click()
  await expect(page).toHaveURL(`${API}/privacy`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy')
  await expect(page.getByText('has not added their details yet').first()).toBeVisible()
  await expect(page.locator('.pin')).toHaveCSS('width', '32px')
})

test('without JavaScript the page still reads', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(HOME)
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(6)
  await expect(page.getByText('bun run setup')).toBeVisible()
  await expect(page.getByRole('radio')).toHaveCount(0)
  await expect(page.getByRole('button')).toHaveCount(0)
  await context.close()
})

test('the home page runs only its own files, and no page can be framed', async ({
  page,
  request,
}) => {
  const policy = async (path: string) =>
    (await request.get(`${API}${path}`)).headers()['content-security-policy']
  expect(await policy('/')).toBe(
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  )
  expect(await policy('/privacy')).toContain("default-src 'none'")
  expect(await policy('/privacy')).toContain("frame-ancestors 'none'")

  // A page that refuses to be framed never gets as far as its stylesheet.
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  await page.goto(`${FIXTURES}/basic.html`)
  await page.evaluate(
    (addresses) => {
      for (const src of addresses) {
        document.body.append(Object.assign(document.createElement('iframe'), { src }))
      }
    },
    [HOME, `${FIXTURES}/demo.html`],
  )
  await expect.poll(() => asked).toContain(`${FIXTURES}/demo.css`)
  expect(asked).toContain(HOME)
  expect(asked).not.toContain(`${API}/landing.css`)
})
