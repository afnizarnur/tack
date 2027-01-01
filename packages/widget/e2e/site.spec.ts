import { expect, type Page, test } from '@playwright/test'
import { API, FIXTURES, tack } from './helpers'

const HOME = `${API}/`
const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const says = (page: Page, text: string) => expect(card(page).first()).toContainText(text)
const pins = (page: Page) => tack(page).locator('.pin')

// WebKit draws only a frame or two per second on GitHub's machines, too few to follow a movement.
const FEW_FRAMES = 'too few frames per second there'
const fewFrames = (browserName: string) => !!process.env.CI && browserName === 'webkit'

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
      'How it works',
      'Run your own Tack',
      'For the people who comment',
      'For the person who runs it',
      'Pin it to yours',
      'Before you start',
    ])
    await expect(page.locator('.feature h3')).toHaveCount(10)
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
    ]) {
      expect(hrefs).toContain(wanted)
    }
    // Those pages are there for who needs them, and the home page does not point at them.
    for (const hidden of ['/privacy', '/terms']) expect(hrefs).not.toContain(hidden)
    for (const href of hrefs.filter((h) => h.startsWith('#'))) {
      await expect(page.locator(href)).toHaveCount(1)
    }
    await expect(pins(page)).toHaveCount(8)
  })

  test('the button starts a comment, and it posts', async ({ page }) => {
    await page.goto(HOME)
    await page.getByRole('button', { name: 'Leave a comment' }).click()
    await expect(tack(page).getByText('Click anywhere to comment')).toBeVisible()
    const box = await page.locator('.lede').boundingBox()
    if (!box) throw new Error('no lede')
    await page.mouse.click(box.x + 60, box.y + 12)
    await page.keyboard.type('Does this work?')
    await tack(page).getByRole('button', { name: 'Post' }).click()
    await says(page, 'Does this work?')
    await expect(pins(page)).toHaveCount(9)
    await showPart(page, 'run')
    await page.waitForTimeout(500)
    await says(page, 'Does this work?')
  })

  test('one thread opens on the prototype, without focus or a scroll', async ({ page }) => {
    await page.goto(HOME)
    await says(page, 'I blinked and the total jumped')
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
    await showPart(page, 'run')
    await page.waitForTimeout(300)
    await expect(card(page)).toHaveCount(0)
  })

  for (const [width, height] of [
    [1100, 800],
    [1440, 900],
    [1440, 1600],
  ]) {
    test(`that thread covers no part of the order in ${width} by ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto(HOME)
      await says(page, 'I blinked and the total jumped')
      const thread = await card(page).boundingBox()
      const order = await page.locator('#order').boundingBox()
      expect(thread?.x).toBeGreaterThan((order?.x ?? 0) + (order?.width ?? 9999))
    })
  }

  test('it closes when the cards come up', async ({ page }) => {
    await page.goto(HOME)
    await says(page, 'I blinked and the total jumped')
    await showPart(page, 'click')
    await expect(card(page)).toHaveCount(0)
  })

  test('one setup step is open at a time, with its picture', async ({ page }) => {
    await page.goto(HOME)
    const step = (name: string) => page.getByRole('button', { name, exact: true })
    const picture = (name: RegExp) => page.getByRole('img', { name })
    await expect(step('Set it up')).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('#clone')).toHaveText('bunx tackit')
    await expect(page.locator('#connect')).toBeHidden()
    await expect(picture(/^Setup lists what it will do/)).toBeVisible()

    await step('Connect your assistant').focus()
    await page.keyboard.press('Enter')
    await expect(step('Connect your assistant')).toBeFocused()
    await expect(step('Connect your assistant')).toHaveAttribute('aria-expanded', 'true')
    await expect(step('Set it up')).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('#connect')).toBeVisible()
    await expect(page.locator('#clone')).toBeHidden()
    await expect(picture(/^Tack is connected to your assistant/)).toBeVisible()
    await expect(picture(/^Setup lists what it will do/)).toBeHidden()
    // Closed steps are as wide as the open one.
    const widths = await page
      .locator('.setup-steps > li')
      .evaluateAll((steps) => steps.map((el) => el.getBoundingClientRect().width))
    expect(new Set(widths).size).toBe(1)
  })

  test('the page below does not move when a setup step opens', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(HOME)
    const end = () => page.locator('#run').evaluate((el) => el.getBoundingClientRect().height)
    const before = await end()
    await page.getByRole('button', { name: 'Connect your assistant', exact: true }).click()
    await expect(page.locator('#connect')).toBeVisible()
    await page.waitForTimeout(800)
    expect(Math.abs((await end()) - before)).toBeLessThanOrEqual(1)
  })

  test('that thread waits until the prototype is on screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 })
    await page.goto(HOME)
    await expect(pins(page)).toHaveCount(8)
    await page.waitForTimeout(300)
    await expect(card(page)).toHaveCount(0)
    await showPart(page, 'shipping')
    await says(page, 'I blinked and the total jumped')
  })

  test('it opens when the styles arrive late', async ({ page }) => {
    await page.route('**/landing.css', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400))
      await route.continue()
    })
    await page.goto(HOME)
    await says(page, 'I blinked and the total jumped')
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

    const bigPin = page.getByRole('button', { name: 'Change the pin’s colour' })
    await expect(page.getByRole('radio')).toHaveCount(0)
    await bigPin.click()
    await page.getByRole('radio', { name: 'Blue' }).click()
    await expect.poll(field).toBe('#c3d9ff')
    await expect(page.getByRole('radio')).toHaveCount(0)
    await expect(button).toHaveCSS('background-color', 'rgb(11, 85, 224)')

    await page.reload()
    expect(await field()).toBe('#c3d9ff')
    await expect(button).toHaveCSS('background-color', 'rgb(11, 85, 224)')

    await bigPin.click()
    await expect(page.getByRole('radio', { name: 'Blue' })).toBeChecked()
    await page.getByRole('radio', { name: 'White' }).click()
    await expect.poll(field).toBe('#c9200f')
    await expect(button).toHaveCSS('background-color', 'rgb(207, 30, 11)')
  })

  test('picking a theme puts it on the comments on the page', async ({ page }) => {
    await page.goto(HOME)
    const host = page.locator('tack-root')
    await expect(host).toHaveAttribute('data-tack-theme', 'tack')
    const midnight = page.getByRole('button', { name: 'Midnight' })
    await midnight.click()
    await expect(midnight).toHaveAttribute('aria-pressed', 'true')
    await expect(host).toHaveAttribute('data-tack-theme', 'midnight')

    await page.getByRole('button', { name: 'Change the pin’s colour' }).click()
    await page.getByRole('radio', { name: 'Blue' }).click()
    await expect(page.locator('[data-look="tack"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(host).toHaveAttribute('data-tack-theme', 'tack')
  })

  test('the ring of colours works with the keyboard', async ({ page }) => {
    await page.goto(HOME)
    const bigPin = page.getByRole('button', { name: 'Change the pin’s colour' })
    await bigPin.focus()
    await page.keyboard.press('Enter')
    await expect(bigPin).toHaveAttribute('aria-expanded', 'true')
    await page.getByRole('radio', { name: 'Red' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('radio', { name: 'Black' })).toBeChecked()
    await expect(page.locator('html')).toHaveAttribute('data-pin', 'black')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('radio')).toHaveCount(0)
    await expect(bigPin).toBeFocused()
  })

  for (const [why, setUp] of [
    ['a narrow window', (page: Page) => page.setViewportSize({ width: 1099, height: 800 })],
    ['reduced motion', (page: Page) => page.emulateMedia({ reducedMotion: 'reduce' })],
  ] as const) {
    test(`no thread opens by itself with ${why}`, async ({ page }) => {
      await setUp(page)
      await page.goto(HOME)
      await expect(pins(page)).toHaveCount(8)
      await showPart(page, 'run')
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

test('the big pin covers none of the words at the top', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(HOME)
  for (const width of [701, 768, 820, 900, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    const gap = await page.evaluate(() => {
      const pin = document.querySelector('.big-pin')?.getBoundingClientRect()
      if (!pin) throw new Error('no pin')
      // The lower disc is the part of the pin that is furthest to the left.
      const disc = { left: pin.left + pin.width * 0.18, top: pin.top + pin.height * 0.3 }
      const words = [...document.querySelectorAll('h1, .lede, .actions > *')].flatMap((el) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return [...range.getClientRects()]
      })
      return Math.min(...words.filter((w) => w.bottom > disc.top).map((w) => disc.left - w.right))
    })
    expect(gap, `${width} wide`).toBeGreaterThan(8)
  }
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
    if (node.parentElement?.closest('script, noscript, .unseen, .skip, .vg')) continue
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

test('the privacy page opens and leads to the terms', async ({ page }) => {
  await page.goto(`${API}/privacy`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy')
  await expect(page.getByText('has not added their details yet').first()).toBeVisible()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Terms' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Terms')
})

test('without JavaScript the page still reads', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(HOME)
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(6)
  for (const id of ['clone', 'connect', 'ask']) await expect(page.locator(`#${id}`)).toBeVisible()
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
    "default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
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

test('every page has its title, icons and sharing tags, without a colon', async ({
  page,
  request,
}) => {
  const titles: Record<string, string> = {
    '/': 'Comment on the prototype itself · Tack',
    '/docs': 'Start here · Tack',
    '/docs/themes': 'Themes · Tack',
    '/docs/setup': 'Add Tack to your project',
    '/privacy': 'Privacy · Tack',
    '/terms': 'Terms · Tack',
  }
  for (const [path, title] of Object.entries(titles)) {
    await page.goto(`${API}${path}`)
    await expect(page, path).toHaveTitle(title)
    const content = (name: string) =>
      page.locator(`meta[property="og:${name}"]`).getAttribute('content')
    for (const name of ['title', 'description']) expect(await content(name), path).toBeTruthy()
    expect(await content('title')).not.toContain(':')
    expect(await content('image'), path).toMatch(/\/share\.png$/)
  }
  for (const file of ['share.png', 'touch-icon.png', 'favicon.png', 'icon.svg']) {
    expect((await request.get(`${API}/${file}`)).status(), file).toBe(200)
  }
})

test.describe('the pictures', () => {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [740, 360],
  ]) {
    test(`all play while scrolling a window of ${width} by ${height}`, async ({
      page,
      browserName,
    }) => {
      test.skip(fewFrames(browserName), FEW_FRAMES)
      await page.setViewportSize({ width, height })
      await page.goto(HOME)
      // The pictures of the closed steps wait until their step is opened.
      const waiting = page.locator('.plays:not(.go):not(.setup-pictures > :not(.on))')
      expect(await waiting.count()).toBeGreaterThan(5)
      const end = await page.evaluate(() => document.documentElement.scrollHeight)
      for (let y = 0; y < end; y += height / 4) {
        await page.evaluate((top) => scrollTo(0, top), y)
        await page.waitForTimeout(30)
      }
      await expect(waiting).toHaveCount(0)
      await expect(page.locator('.paper').last()).toHaveCSS('opacity', '1')
    })
  }

  test('the picture of a setup step plays when the step is opened', async ({ page }) => {
    await page.goto(HOME)
    await page.locator('.setup-pictures').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await expect(page.locator('.v-run')).toHaveClass(/\bgo\b/)
    for (const [name, picture] of [
      ['Connect your assistant', '.v-connect'],
      ['Ask it to add Tack', '.v-link'],
    ]) {
      await expect(page.locator(picture)).not.toHaveClass(/\bgo\b/)
      await page.getByRole('button', { name, exact: true }).click()
      await expect(page.locator(picture)).toHaveClass(/\bgo\b/)
      const length = await page
        .locator(picture)
        .evaluate((el) => el.getAnimations({ subtree: true }).length)
      expect(length).toBeGreaterThan(0)
    }
  })

  test('loop while they are on screen, and rest as they are drawn', async ({ page }) => {
    await page.goto(HOME)
    const pin = page.locator('.v-follow .tack-pin')
    const row = page.locator('.v-follow .r4')
    await pin.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const gaps = await page.evaluate(async () => {
      const top = (query: string) =>
        document.querySelector(query)?.getBoundingClientRect().top ?? Number.NaN
      const found = { gaps: new Set<number>(), turns: 0 }
      let last = top('.v-follow .r4')
      let way = 0
      for (const end = performance.now() + 9000; performance.now() < end; ) {
        await new Promise(requestAnimationFrame)
        const now = top('.v-follow .r4')
        found.gaps.add(Math.round(now - top('.v-follow .tack-pin')))
        const next = Math.sign(Math.round(now - last))
        if (next && next !== way) {
          found.turns++
          way = next
        }
        last = now
      }
      return { gaps: [...found.gaps], turns: found.turns }
    })
    // Down, back up and down again, with the marker on its row the whole time.
    expect(gaps.turns).toBeGreaterThanOrEqual(3)
    expect(Math.max(...gaps.gaps) - Math.min(...gaps.gaps)).toBeLessThanOrEqual(1)
    await expect(row).toBeVisible()
  })

  test('the open thread leaves with the prototype, unless someone uses it', async ({ page }) => {
    await page.goto(HOME)
    await says(page, 'I blinked and the total jumped')
    await page.locator('#host').evaluate((el) => el.scrollIntoView())
    await expect(card(page)).toHaveCount(0)

    await page.reload()
    await page.evaluate(() => scrollTo(0, 0))
    await says(page, 'I blinked and the total jumped')
    await tack(page).getByRole('textbox', { name: 'Reply' }).click()
    await page.locator('#host').evaluate((el) => el.scrollIntoView())
    await page.waitForTimeout(500)
    await says(page, 'I blinked and the total jumped')
  })

  test('the rows of the admin page keep their words on one line, clear of the buttons', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(HOME)
    for (const width of [360, 390, 660, 768, 940, 1100, 1280, 1680, 2342]) {
      await page.setViewportSize({ width, height: 900 })
      const rows = await page.locator('.v-admin .hero-part .line').evaluateAll((lines) =>
        lines.map((line) => {
          const words = line.querySelector('small') as Element
          const tools = line.querySelector('.tools') as Element
          const range = document.createRange()
          range.selectNodeContents(words)
          return {
            lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
            gap: tools.getBoundingClientRect().left - range.getBoundingClientRect().right,
          }
        }),
      )
      for (const row of rows) {
        expect(row.lines, `${width}`).toBe(1)
        expect(row.gap, `${width}`).toBeGreaterThan(2)
      }
    }
  })

  test('the Slack message counts the comments that drop into it', async ({ page }) => {
    await page.goto(HOME)
    const picture = page.locator('.v-slack')
    await expect(picture).toHaveClass(/plays/)
    const seen = await picture.evaluate((el) => {
      const parts = el.getAnimations({ subtree: true })
      const box = (query: string) => (el.querySelector(query) as Element).getBoundingClientRect()
      return [1.1, 1.9, 2.3, 3].map((seconds) => {
        for (const part of parts) {
          part.pause()
          part.currentTime = seconds * 1000
        }
        const message = box('.hero-part')
        return {
          count: [...el.querySelectorAll('.count i')]
            .filter((i) => Number(getComputedStyle(i).opacity) > 0.9)
            .map((i) => i.textContent)
            .join(),
          landed: ['one', 'two', 'three'].filter((name) => {
            const face = box(`.faces .${name} img`)
            const shown = getComputedStyle(el.querySelector(`.faces .${name} img`) as Element)
            return (
              Number(shown.opacity) > 0 && face.bottom < message.bottom && face.top > message.top
            )
          }).length,
        }
      })
    })
    expect(seen.map((moment) => moment.count)).toEqual(['1', '1', '2', '3'])
    expect(seen[0].landed).toBe(0)
    expect(seen[3].landed).toBe(3)
  })

  test('stay still with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(HOME)
    await expect(page.getByRole('heading', { name: 'Before you start' })).toBeVisible()
    await expect(page.locator('.plays')).toHaveCount(0)
  })
})

test('a link to a part of the page glides there, and jumps with reduced motion', async ({
  page,
  browserName,
}) => {
  test.skip(fewFrames(browserName), FEW_FRAMES)
  const passed = () =>
    page.evaluate(async () => {
      const seen = new Set<number>()
      for (const end = performance.now() + 1300; performance.now() < end; ) {
        await new Promise(requestAnimationFrame)
        seen.add(Math.round(scrollY))
      }
      return { stops: seen.size, top: document.getElementById('run')?.getBoundingClientRect().top }
    })
  const run = page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Run your own' })
  await page.goto(HOME)
  await run.click()
  const slow = await passed()
  expect(slow.stops).toBeGreaterThan(5)
  expect(Math.abs((slow.top ?? 999) - 24)).toBeLessThan(3)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(HOME)
  await run.click()
  expect((await passed()).stops).toBeLessThan(4)
})
