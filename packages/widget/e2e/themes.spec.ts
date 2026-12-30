import { expect, type Locator, type Page, test } from '@playwright/test'
import { THEMES } from '../src/theme'
import {
  apiClient,
  commentButton,
  FIXTURES,
  newProject,
  type OpenOptions,
  openWithReview,
  reviewer,
  tack,
} from './helpers'

const list = (page: Page) => tack(page).getByRole('dialog', { name: 'Comments', exact: true })

const background = (page: Page) => list(page).evaluate((el) => getComputedStyle(el).backgroundColor)

async function open(page: Page, attrs: OpenOptions['attrs'] = {}) {
  await openWithReview(page, 'basic.html', { attrs, as: null })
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

for (const [theme, dark] of [
  ['tack', 'rgb(31, 31, 34)'],
  ['ink', 'rgb(22, 22, 24)'],
] as const) {
  test(`${theme} follows the system, and the mode lock wins`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await openList(page, { theme })
    expect(await background(page)).toBe(dark)
    await openList(page, { theme, mode: 'light' })
    expect(await background(page)).toBe('rgb(255, 255, 255)')
    await page.emulateMedia({ colorScheme: 'light' })
    await openList(page, { theme, mode: 'dark' })
    expect(await background(page)).toBe(dark)
  })
}

test('Tack is the default, with its own button colour or the one in the tag', async ({ page }) => {
  await open(page)
  await expect(tack(page)).toHaveAttribute('data-tack-theme', 'tack')
  await expect(commentButton(page)).toHaveCSS('background-color', 'rgb(207, 30, 11)')
  await open(page, { accent: '#ffe08a' })
  await expect(commentButton(page)).toHaveCSS('background-color', 'rgb(255, 224, 138)')
  await expect(commentButton(page)).toHaveCSS('color', 'rgb(23, 24, 26)')
  await page.addStyleTag({ content: 'tack-root { --tack-accent: rgb(1, 2, 3) }' })
  await expect(commentButton(page)).toHaveCSS('background-color', 'rgb(1, 2, 3)')
})

test('the panel gets Inter from the Tack server, and works when the page blocks it', async ({
  page,
}) => {
  const loaded = () =>
    page.evaluate(() =>
      [...document.fonts].some((f) => f.family.includes('Tack Inter') && f.status === 'loaded'),
    )
  await openList(page)
  await expect.poll(loaded).toBe(true)
  await page.route('**/fonts/inter.woff2', (route) => route.abort())
  await openList(page)
  await expect(list(page)).toBeVisible()
  expect(await loaded()).toBe(false)
})

async function pinAt(page: Page, attrs: OpenOptions['attrs'], as = reviewer('Nico')) {
  const project = await newProject(page.request)
  const res = await apiClient(page.request, project, as).post('/threads', {
    pageUrl: `${FIXTURES}/basic.html`,
    anchor: {
      selector: 'body',
      text: '',
      index: 0,
      offsetX: 30,
      offsetY: 20,
      spot: { x: 0.3, y: 300 },
    },
    element: { text: '', values: {}, markup: '' },
    viewport: { width: 1280, height: 720 },
    theme: 'light',
    userAgent: 'e2e',
    body: 'Here',
  })
  expect(res.status(), await res.text()).toBe(201)
  await openWithReview(page, 'basic.html', { project, attrs, as: reviewer('Rodrigo') })
  const pin = tack(page).getByRole('button', { name: 'Comment by Nico' })
  await expect(pin).toBeVisible()
  return pin
}

const boxOf = (part: Locator) => part.evaluate((el) => el.getBoundingClientRect().toJSON())

for (const shape of ['teardrop', 'speech', 'tag', 'tile']) {
  test(`the tip of a ${shape} pin lands on its spot`, async ({ page }) => {
    const pin = await pinAt(page, { pin: shape })
    const tip = await pin.evaluate((el) => {
      const matrix = new DOMMatrix(getComputedStyle(el).transform)
      return { x: matrix.e, y: matrix.f + 28 }
    })
    const fill = await boxOf(pin.locator('.pin-fill'))
    expect(Math.abs(fill.left - tip.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(fill.bottom - tip.y)).toBeLessThanOrEqual(1)
  })
}

test('the ring goes around the tail too', async ({ page }) => {
  const pin = await pinAt(page, { pin: 'speech' })
  const reach = await pin.locator('.pin-ring').evaluate((el) => {
    const style = getComputedStyle(el)
    return { stroke: style.stroke, width: Number.parseFloat(style.strokeWidth) }
  })
  expect(reach.stroke).toBe('rgb(59, 148, 253)')
  expect(reach.width).toBeGreaterThanOrEqual(6)
  const paths = await pin.locator('path').evaluateAll((all) => all.map((p) => p.getAttribute('d')))
  expect(new Set(paths).size).toBe(1)
})

test('a photo stays round in a square pin, and initials show when it fails', async ({ page }) => {
  let ok = true
  await page.route('https://lh3.googleusercontent.com/**', (route) =>
    ok
      ? route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M0 0h9v9H0z"/></svg>',
        })
      : route.abort(),
  )
  const who = { ...reviewer('Nico'), picture: 'https://lh3.googleusercontent.com/a/nico' }
  const pin = await pinAt(page, { pin: 'tag' }, who)
  const photo = pin.locator('.photo')
  await expect(photo).toBeVisible()
  const round = await photo.evaluate((el) => {
    const { width, height } = el.getBoundingClientRect()
    return (
      Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) >= width / 2 &&
      Math.abs(width - height) < 0.1
    )
  })
  expect(round).toBe(true)
  ok = false
  await page.reload()
  await expect(photo).toHaveCount(0)
  await expect(pin).toContainText('N')
})

const toolbar = (page: Page) => tack(page).getByRole('toolbar', { name: 'Tack' })

async function settledBox(locator: Locator) {
  await locator.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  return boxOf(locator)
}

test('a docked sidebar gives way on narrow windows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openList(page, { sidebar: 'docked' })
  expect(await settledBox(list(page))).toMatchObject({ top: 0, right: 1280, height: 800 })

  await page.setViewportSize({ width: 990, height: 800 })
  const floating = await settledBox(list(page))
  expect(floating.right).toBeLessThan(990)
  expect(floating.bottom).toBeLessThanOrEqual((await settledBox(toolbar(page))).top)

  await page.setViewportSize({ width: 1280, height: 800 })
  expect((await settledBox(list(page))).height).toBe(800)
})

test('a docked sidebar never covers the toolbar', async ({ page }) => {
  await pinAt(page, { theme: 'console' })
  const comments = tack(page).locator('[data-launcher="comments"]')
  await commentButton(page).evaluate((el: HTMLElement) => el.click())
  await expect(tack(page).getByText('Click anything to comment')).toBeVisible()
  await comments.evaluate((el: HTMLElement) => el.click())
  await expect(list(page)).toBeVisible()
  const covered: string[] = []
  for (const hint of ['Click anything to comment', 'Click where this comment belongs']) {
    await tack(page).evaluate((host, text) => {
      const node = host.shadowRoot?.querySelector('.bar-hint')?.firstChild
      if (node) node.nodeValue = text
    }, hint)
    for (const theme of ['console', 'oracle', 'office', 'aubergine']) {
      await tack(page).evaluate((host, id) => {
        host.dataset.tackTheme = id
      }, theme)
      for (let width = 980; width <= 1240; width += 20) {
        await page.setViewportSize({ width, height: 500 })
        const bar = await settledBox(toolbar(page))
        const side = await settledBox(list(page))
        if (side.left < bar.right && side.bottom > bar.top)
          covered.push(`${theme} ${hint} ${width}`)
      }
    }
  }
  expect(covered).toEqual([])
})

test('a docked sidebar is a normal sheet on phones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await openList(page)
  const ink = await settledBox(list(page))
  await openList(page, { sidebar: 'docked', rows: 'plain' })
  expect(await settledBox(list(page))).toEqual(ink)
})

for (const [theme, card, bar] of [
  ['paper', 'rgb(247, 239, 227)', 'rgb(58, 42, 32)'],
  ['console', 'rgb(16, 16, 16)', 'rgb(9, 9, 9)'],
  ['frost', /^rgba\(255, 255, 255, 0\.74/, /^rgba\(255, 255, 255, 0\.74/],
] as const) {
  test(`${theme} reaches the card, toolbar and pins`, async ({ page }) => {
    const pin = await pinAt(page, { theme })
    const ink = await pin.locator('.pin-fill').evaluate((el) => getComputedStyle(el).fill)
    const own = await tack(page).evaluate(
      (host, index) => {
        const probe = document.createElement('i')
        probe.style.color = getComputedStyle(host).getPropertyValue(`--tack-pin-${index}`)
        document.body.append(probe)
        return getComputedStyle(probe).color
      },
      await pin.getAttribute('data-color'),
    )
    expect(ink).toBe(own)
    await pin.evaluate((el: HTMLElement) => el.click())
    const open = tack(page).getByRole('dialog', { name: 'Comment thread' })
    await expect(open).toHaveCSS('background-color', card)
    await expect(toolbar(page)).toHaveCSS('background-color', bar)
  })
}

test("a theme's own row colour wins over the shared card rows", async ({ page }) => {
  await pinAt(page, { theme: 'sunset' })
  await tack(page)
    .locator('[data-launcher="comments"]')
    .evaluate((el: HTMLElement) => el.click())
  await expect(list(page).locator('.list-row').first()).toHaveCSS(
    'background-color',
    'rgba(34, 8, 18, 0.7)',
  )
})

test('keyboard focus can be seen in every theme', async ({ page }) => {
  await pinAt(page, {})
  await tack(page)
    .locator('[data-launcher="comments"]')
    .evaluate((el: HTMLElement) => el.click())
  await expect(list(page).locator('.list-row')).toHaveCount(1)
  await page.keyboard.press('Tab')
  const hidden = await tack(page).evaluate((host, themes) => {
    const root = host.shadowRoot as ShadowRoot
    const parts = ['[data-launcher="comments"]', '[data-launcher="pins"]', '.list-row', '.search']
    root.querySelector('.list-row')?.setAttribute('aria-current', 'true')
    const style = document.createElement('style')
    style.textContent = '* { transition: none !important }'
    root.append(style)
    return themes.flatMap((theme) => {
      host.dataset.tackTheme = theme
      return parts
        .filter((part) => {
          const el = root.querySelector(part) as HTMLElement
          el.blur()
          const plain = getComputedStyle(el).boxShadow
          el.focus()
          const focused = getComputedStyle(el).boxShadow
          return focused === plain || focused === 'none'
        })
        .map((part) => `${theme} ${part}`)
    })
  }, Object.keys(THEMES))
  expect(hidden).toEqual([])
})

test("Ink's card shadow and edge follow the public tokens", async ({ page }) => {
  for (const mode of ['light', 'dark']) {
    await openList(page, { mode })
    await page.addStyleTag({
      content:
        'tack-root { --tack-edge: rgb(1, 2, 3); --tack-edge-width: 3px; --tack-shadow-card: 0 9px 9px rgb(4, 5, 6) }',
    })
    await expect
      .poll(() => list(page).evaluate((el) => getComputedStyle(el).boxShadow))
      .toBe('rgb(1, 2, 3) 0px 0px 0px 3px, rgb(4, 5, 6) 0px 9px 9px 0px')
  }
})
