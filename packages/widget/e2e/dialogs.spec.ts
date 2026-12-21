import { expect, type Locator, type Page, test } from '@playwright/test'
import { commentButton, openWithReview, stet } from './helpers'

const composer = (page: Page) => stet(page).getByRole('dialog', { name: 'New comment' })
const threadCard = (page: Page) => stet(page).getByRole('dialog', { name: 'Comment thread' })
const list = (page: Page) => stet(page).getByRole('dialog', { name: 'Comments' })
const nameField = (page: Page) => stet(page).getByRole('textbox', { name: 'Your name' })
const bodyField = (page: Page) => stet(page).getByRole('textbox', { name: 'Comment', exact: true })
const pinBy = (page: Page, name: string) =>
  stet(page).getByRole('button', { name: `Comment by ${name}` })
const commentsButton = (page: Page) =>
  stet(page).getByRole('button', { name: /^Comments(, \d+ open)?$/ })

type TrapOptions = {
  phase?: 'bubble' | 'capture'
  inert?: boolean
  pointerNone?: boolean
  focusout?: boolean
}

async function ready(page: Page) {
  await openWithReview(page, 'dialogs.html')
  await expect(commentButton(page)).toBeVisible()
}

function openTrap(page: Page, options: TrapOptions = {}) {
  return page.evaluate(
    (o) => (window as unknown as { openTrap(o: object): void }).openTrap(o),
    options,
  )
}

function closeTrap(page: Page) {
  return page.evaluate(() => (window as unknown as { closeTrap(): void }).closeTrap())
}

const pulls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __pulls: number }).__pulls)
const events = (page: Page) =>
  page.evaluate(() => (window as unknown as { __events: string[] }).__events)

const hostParent = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector('stet-root')
    const parent = host?.parentElement
    return {
      parent: parent ? parent.id || parent.localName : null,
      last: parent?.lastElementChild === host,
      inert: host ? host.closest('[inert]') !== null : null,
    }
  })

const ownChildren = (page: Page, id: string) =>
  page.evaluate(
    (dialogId) =>
      Array.from(document.getElementById(dialogId)?.children ?? [])
        .filter((el) => el.localName !== 'stet-root')
        .map((el) => el.outerHTML)
        .join(''),
    id,
  )

async function center(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('no box')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function pickIn(page: Page, selector: string) {
  await page.keyboard.press('c')
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  const at = await center(page.locator(selector))
  await page.mouse.click(at.x, at.y)
  await expect(composer(page)).toBeVisible()
}

async function post(page: Page, body: string, name = 'Rodrigo') {
  if (await nameField(page).count()) {
    await nameField(page).click()
    await page.keyboard.type(name)
  }
  await bodyField(page).click()
  await page.keyboard.type(body)
  await expect(bodyField(page)).toHaveValue(body)
  await expect(bodyField(page)).toBeFocused()
  const response = page.waitForResponse(
    (r) => r.url() === 'http://localhost:8787/v1/threads' && r.request().method() === 'POST',
  )
  await stet(page).getByRole('button', { name: 'Post' }).click()
  expect((await response).status()).toBe(201)
  await expect(composer(page)).toHaveCount(0)
}

async function pinOnTop(page: Page, name: string) {
  const at = await center(pinBy(page, name))
  return page.evaluate(({ x, y }) => {
    const top = document.elementFromPoint(x, y)
    const inner = top?.shadowRoot?.elementFromPoint(x, y)
    return top?.localName === 'stet-root' && !!inner?.closest('.pin')
  }, at)
}

for (const phase of ['bubble', 'capture'] as const) {
  test(`comment inside a focus-trapping dialog that listens in the ${phase} phase`, async ({
    page,
  }) => {
    await ready(page)
    await openTrap(page, { phase, pointerNone: true })
    await expect(page.locator('#trap-ok')).toBeFocused()
    await pickIn(page, '#trap-ok')
    await post(page, `Trap ${phase}`)
    expect(await pulls(page)).toBe(0)
    await expect(threadCard(page)).toBeFocused()
    await expect(pinBy(page, 'Rodrigo')).toBeVisible()
    expect(await pinOnTop(page, 'Rodrigo')).toBe(true)
    expect(await hostParent(page)).toMatchObject({ parent: 'html' })
    await expect(page.locator('#trap')).toBeVisible()
  })
}

test('a trap that pulls focus back on focusout lets focus move into the widget', async ({
  page,
}) => {
  await ready(page)
  await openTrap(page, { focusout: true })
  await page.locator('#trap-input').click()
  await commentsButton(page).click()
  await expect(list(page)).toBeVisible()
  const search = list(page).getByRole('textbox', { name: 'Search comments' })
  await search.click()
  await page.keyboard.type('invite')
  await expect(search).toHaveValue('invite')
  await expect(search).toBeFocused()
  expect(await pulls(page)).toBe(0)
  await page.locator('#trap-input').click()
  await expect(page.locator('#trap-input')).toBeFocused()
})

test('body pointer-events none does not reach the widget', async ({ page }) => {
  await ready(page)
  await openTrap(page, { pointerNone: true })
  expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).toBe('none')
  await commentButton(page).click()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  await commentButton(page).click()
  await commentsButton(page).click()
  await expect(list(page)).toBeVisible()
})

test('a page that makes every sibling of its dialog inert gets the widget moved inside it', async ({
  page,
}) => {
  await ready(page)
  const before = await ownChildren(page, 'trap')
  await openTrap(page, { inert: true, phase: 'capture' })
  await expect.poll(() => hostParent(page)).toEqual({ parent: 'trap', last: true, inert: false })
  expect(await page.locator('stet-root').getAttribute('aria-hidden')).toBeNull()
  await pickIn(page, '#trap-text')
  await post(page, 'Inert siblings')
  await expect(pinBy(page, 'Rodrigo')).toBeVisible()
  expect(await pinOnTop(page, 'Rodrigo')).toBe(true)
  await closeTrap(page)
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'html', inert: false })
  expect(await ownChildren(page, 'trap')).toBe(before)
  await commentButton(page).click()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
})

test('comment inside a native modal dialog, then the widget goes back to <html>', async ({
  page,
}) => {
  await ready(page)
  const before = await ownChildren(page, 'native')
  await page.locator('#open-native').click()
  await expect(page.locator('#native')).toBeVisible()
  await expect.poll(() => hostParent(page)).toEqual({ parent: 'native', last: true, inert: false })
  await pickIn(page, '#native-ok')
  await post(page, 'Save should say Done')
  await expect(pinBy(page, 'Rodrigo')).toBeVisible()
  expect(await pinOnTop(page, 'Rodrigo')).toBe(true)
  await threadCard(page).getByRole('button', { name: 'Close' }).click()
  await page.locator('#native-close').click()
  await expect(page.locator('#native')).toBeHidden()
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'html' })
  expect(await ownChildren(page, 'native')).toBe(before)
  expect(
    await page.evaluate(
      () => document.querySelector('stet-root')?.parentNode === document.documentElement,
    ),
  ).toBe(true)
  await commentButton(page).click()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
})

test('nested modal dialogs hold the widget in the topmost one', async ({ page }) => {
  await ready(page)
  await page.locator('#open-native').click()
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'native' })
  await page.locator('#open-nested').click()
  await expect.poll(() => hostParent(page)).toEqual({ parent: 'nested', last: true, inert: false })
  await pickIn(page, '#nested-text')
  await post(page, 'Digest on Monday?')
  await expect(pinBy(page, 'Rodrigo')).toBeVisible()
  await threadCard(page).getByRole('button', { name: 'Close' }).click()
  await page.locator('#nested-close').click()
  await expect.poll(() => hostParent(page)).toEqual({ parent: 'native', last: true, inert: false })
  await commentButton(page).click()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  await commentButton(page).click()
  await page.locator('#native-close').click()
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'html' })
})

test('the widget comes back after the page replaces its dialog content', async ({ page }) => {
  await ready(page)
  await page.locator('#open-native').click()
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'native' })
  await page.evaluate(() => {
    const dialog = document.getElementById('native') as HTMLDialogElement
    dialog.innerHTML =
      '<p id="replaced">Saved.</p><button id="replaced-close" type="button">Close</button>'
  })
  await expect.poll(() => hostParent(page)).toEqual({ parent: 'native', last: true, inert: false })
  await commentButton(page).click()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  await commentButton(page).click()
  await page.evaluate(() => (document.getElementById('native') as HTMLDialogElement).close())
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'html' })
  expect(await ownChildren(page, 'native')).toBe(
    '<p id="replaced">Saved.</p><button id="replaced-close" type="button">Close</button>',
  )
})

test('the widget survives its dialog being removed from the page', async ({ page }) => {
  await ready(page)
  await page.locator('#open-native').click()
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'native' })
  await page.evaluate(() => document.getElementById('native')?.remove())
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'html' })
  await commentButton(page).click()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  const at = await center(page.locator('#intro'))
  await page.mouse.click(at.x, at.y)
  await expect(composer(page)).toBeVisible()
})

test.describe('Escape while a page dialog is open', () => {
  test('goes to a native dialog when Stet has nothing open', async ({ page }) => {
    await ready(page)
    await page.locator('#open-native').click()
    await expect(page.locator('#native')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#native')).toBeHidden()
    await expect.poll(() => events(page)).toEqual(['native-cancel', 'native-close'])
  })

  test('stays with Stet for comment mode and an open card in a native dialog', async ({ page }) => {
    await ready(page)
    await page.locator('#open-native').click()
    await page.keyboard.press('c')
    await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('#native')).toBeVisible()
    await pickIn(page, '#native-text')
    await page.keyboard.press('Escape')
    await expect(composer(page)).toHaveCount(0)
    await expect(page.locator('#native')).toBeVisible()
    await pickIn(page, '#native-text')
    await post(page, 'Say which emails')
    await expect(threadCard(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(threadCard(page)).toHaveCount(0)
    await expect(page.locator('#native')).toBeVisible()
    expect(await events(page)).toEqual([])
  })

  test('goes to a trap dialog when Stet has nothing open', async ({ page }) => {
    await ready(page)
    await openTrap(page, { phase: 'capture' })
    await page.keyboard.press('Escape')
    await expect(page.locator('#trap')).toBeHidden()
    expect(await events(page)).toEqual(['trap-escape'])
  })

  test('stays with Stet for comment mode, a draft and an open card in a trap dialog', async ({
    page,
  }) => {
    await ready(page)
    await openTrap(page, { phase: 'capture' })
    await page.keyboard.press('c')
    await page.keyboard.press('Escape')
    await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
    await pickIn(page, '#trap-text')
    await page.keyboard.press('Escape')
    await expect(composer(page)).toHaveCount(0)
    await pickIn(page, '#trap-text')
    await post(page, 'Name the sender')
    await expect(threadCard(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(threadCard(page)).toHaveCount(0)
    await commentsButton(page).click()
    await expect(list(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(list(page)).toHaveCount(0)
    await expect(page.locator('#trap')).toBeVisible()
    expect(await events(page)).toEqual([])
  })
})

test('a comment in a dialog is Not on screen while it is closed and returns when it opens', async ({
  page,
}) => {
  await ready(page)
  await page.locator('#open-native').click()
  await pickIn(page, '#native-text')
  await post(page, 'Which emails?')
  await threadCard(page).getByRole('button', { name: 'Close' }).click()
  await expect(pinBy(page, 'Rodrigo')).toBeVisible()
  await page.locator('#native-close').click()
  await expect(pinBy(page, 'Rodrigo')).toHaveCount(0)
  await commentsButton(page).click()
  await expect(list(page).getByRole('heading', { name: 'Not on screen' })).toBeVisible()
  await expect(list(page).getByRole('button', { name: /^Rodrigo,/ })).toBeVisible()
  await list(page).getByRole('button', { name: 'Close' }).click()
  await expect(list(page)).toHaveCount(0)
  await page.locator('#open-native').click()
  await expect(pinBy(page, 'Rodrigo')).toBeVisible()
  await page.reload()
  await expect(commentButton(page)).toBeVisible()
  await expect(pinBy(page, 'Rodrigo')).toHaveCount(0)
  await page.locator('#open-native').click()
  await expect(pinBy(page, 'Rodrigo')).toBeVisible()
  expect(await pinOnTop(page, 'Rodrigo')).toBe(true)
})
