import { randomUUID } from 'node:crypto'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { apiClient, commentButton, FIXTURES, openWithReview, tack } from './helpers'

const composer = (page: Page) => tack(page).getByRole('dialog', { name: 'New comment' })
const threadCard = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const list = (page: Page) => tack(page).getByRole('dialog', { name: 'Comments' })
const nameField = (page: Page) => tack(page).getByRole('textbox', { name: 'Your name' })
const bodyField = (page: Page) => tack(page).getByRole('textbox', { name: 'Comment', exact: true })
const pinBy = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: `Comment by ${name}` })
const commentsButton = (page: Page) =>
  tack(page).getByRole('button', { name: /^Comments(, \d+ open)?(, \d+ unread)?$/ })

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
    const host = document.querySelector('tack-root')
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
        .filter((el) => el.localName !== 'tack-root')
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
  await tack(page).getByRole('button', { name: 'Post' }).click()
  expect((await response).status()).toBe(201)
  await expect(composer(page)).toHaveCount(0)
}

async function pinOnTop(page: Page, name: string) {
  const at = await center(pinBy(page, name))
  return page.evaluate(({ x, y }) => {
    const top = document.elementFromPoint(x, y)
    const inner = top?.shadowRoot?.elementFromPoint(x, y)
    return top?.localName === 'tack-root' && !!inner?.closest('.pin')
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
  expect(await page.locator('tack-root').getAttribute('aria-hidden')).toBeNull()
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
      () => document.querySelector('tack-root')?.parentNode === document.documentElement,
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

test('the widget comes back when the page replaces the children of <html>', async ({ page }) => {
  await ready(page)
  await pickIn(page, '#intro')
  await post(page, 'Pinned first')
  await tack(page).getByRole('button', { name: 'Close' }).first().click()
  await expect(threadCard(page)).toHaveCount(0)
  await page.evaluate(() => document.documentElement.replaceChildren(document.head, document.body))
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'html', last: true })
  expect(await pinOnTop(page, 'Rodrigo')).toBe(true)
  await pinBy(page, 'Rodrigo').click()
  await expect(threadCard(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(threadCard(page)).toHaveCount(0)

  await pickIn(page, '#intro')
  await bodyField(page).click()
  await page.keyboard.type('Still here')
  await page.evaluate(() => document.documentElement.replaceChildren(document.head, document.body))
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'html', last: true })
  await expect(composer(page)).toBeVisible()
  await expect(bodyField(page)).toHaveValue('Still here')
  expect(await pinOnTop(page, 'Rodrigo')).toBe(true)
})

test.describe('Escape while a page dialog is open', () => {
  test('goes to a native dialog when Tack has nothing open', async ({ page }) => {
    await ready(page)
    await page.locator('#open-native').click()
    await expect(page.locator('#native')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#native')).toBeHidden()
    await expect.poll(() => events(page)).toEqual(['native-cancel', 'native-close'])
  })

  test('stays with Tack for comment mode and an open card in a native dialog', async ({ page }) => {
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

  test('goes to a trap dialog when Tack has nothing open', async ({ page }) => {
    await ready(page)
    await openTrap(page, { phase: 'capture' })
    await page.keyboard.press('Escape')
    await expect(page.locator('#trap')).toBeHidden()
    expect(await events(page)).toEqual(['trap-escape'])
  })

  test('stays with Tack for comment mode, a draft and an open card in a trap dialog', async ({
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

const focusAt = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement
    if (active?.localName !== 'tack-root') return active?.id || active?.localName || null
    const inner = active.shadowRoot?.activeElement
    return `tack:${inner?.getAttribute('aria-label') ?? inner?.localName ?? ''}`
  })

async function watchField(page: Page) {
  await page.evaluate(() => {
    const seen = { blur: 0, focusout: 0, root: 0 }
    ;(window as unknown as { __field: typeof seen }).__field = seen
    const input = document.getElementById('trap-input') as HTMLElement
    input.addEventListener('blur', () => seen.blur++)
    input.addEventListener('focusout', () => seen.focusout++)
    document.getElementById('root')?.addEventListener('focusout', (event) => {
      if (event.target === input) seen.root++
    })
  })
  return () =>
    page.evaluate(
      () =>
        (window as unknown as { __field: { blur: number; focusout: number; root: number } })
          .__field,
    )
}

test('the page field still sees its own blur and focusout when focus moves into a reply', async ({
  page,
}) => {
  await ready(page)
  await pickIn(page, '#intro')
  await post(page, 'Say who gets emailed')
  await openTrap(page, { focusout: true })
  const seen = await watchField(page)
  await page.locator('#trap-input').click()
  const reply = threadCard(page).getByRole('textbox', { name: 'Reply' })
  await reply.click()
  await page.keyboard.type('Only admins')
  await expect(reply).toHaveValue('Only admins')
  await expect(reply).toBeFocused()
  expect(await seen()).toEqual({ blur: 1, focusout: 1, root: 1 })
  expect(await pulls(page)).toBe(0)
})

for (const phase of ['bubble', 'capture'] as const) {
  test(`a focusout trap registered before Tack in the ${phase} phase still pulls focus back (known limit)`, async ({
    page,
  }) => {
    await ready(page)
    await openTrap(page)
    await page.evaluate((p) => {
      ;(window as unknown as { __earlyTrap: string }).__earlyTrap = p
    }, phase)
    await page.locator('#trap-input').click()
    await commentButton(page).click()
    expect(await focusAt(page)).toBe('trap-input')
    expect(await pulls(page)).toBe(1)
    await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  })
}

test('Escape on the page leaves a typed draft alone and closes an empty one', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await expect(commentButton(page)).toBeVisible()
  await page.evaluate(() => {
    const seen: boolean[] = []
    ;(window as unknown as { __esc: boolean[] }).__esc = seen
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') seen.push(event.defaultPrevented)
    })
  })
  const escapes = () => page.evaluate(() => (window as unknown as { __esc: boolean[] }).__esc)
  await pickIn(page, '[data-testid="card-books"]')
  await nameField(page).fill('Rodrigo')
  await bodyField(page).fill('Keep me')
  await page.locator('#counter-button').click()
  expect(await focusAt(page)).toBe('counter-button')
  await page.keyboard.press('Escape')
  await expect(composer(page)).toBeVisible()
  await expect(bodyField(page)).toHaveValue('Keep me')
  expect(await escapes()).toEqual([false])
  await composer(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(composer(page)).toHaveCount(0)

  await pickIn(page, '[data-testid="card-books"]')
  await expect(bodyField(page)).toHaveValue('')
  await page.locator('#counter-button').click()
  await page.keyboard.press('Escape')
  await expect(composer(page)).toHaveCount(0)
  expect(await escapes()).toEqual([false])
})

test('a modal that opens while the composer is typed in takes focus, and the draft moves with the widget', async ({
  page,
}) => {
  await ready(page)
  await pickIn(page, '#intro')
  await nameField(page).fill('Rodrigo')
  await bodyField(page).click()
  await page.keyboard.type('Half a thought')
  await expect(bodyField(page)).toBeFocused()
  await page.evaluate(() => (document.getElementById('native') as HTMLDialogElement).showModal())
  await expect.poll(() => hostParent(page)).toEqual({ parent: 'native', last: true, inert: false })
  expect(await focusAt(page)).toBe('native-ok')
  await expect(composer(page)).toBeVisible()
  await expect(bodyField(page)).toHaveValue('Half a thought')
  await bodyField(page).click()
  await page.keyboard.type(', finished')
  await expect(bodyField(page)).toHaveValue('Half a thought, finished')
})

test('the holding dialog closing while the composer is typed in keeps the text and leaves focus to the page', async ({
  page,
}) => {
  await ready(page)
  await page.locator('#open-native').click()
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'native' })
  await pickIn(page, '#native-text')
  await nameField(page).fill('Rodrigo')
  await bodyField(page).click()
  await page.keyboard.type('Typed inside')
  await expect(bodyField(page)).toBeFocused()
  await page.evaluate(() => (document.getElementById('native') as HTMLDialogElement).close())
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'html' })
  await expect(composer(page)).toBeVisible()
  await expect(bodyField(page)).toHaveValue('Typed inside')
  expect(await focusAt(page)).toBe('open-native')
})

test('the holding dialog closing while a reply is typed with nothing else focused restores the reply field', async ({
  page,
}) => {
  await ready(page)
  await page.locator('#open-native').click()
  await pickIn(page, '#native-text')
  await post(page, 'First')
  const reply = threadCard(page).getByRole('textbox', { name: 'Reply' })
  await reply.click()
  await page.keyboard.type('Second')
  await page.evaluate(() => {
    const dialog = document.getElementById('native') as HTMLDialogElement
    ;(document.getElementById('open-native') as HTMLButtonElement).disabled = true
    dialog.close()
  })
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'html' })
  await expect(threadCard(page)).toBeVisible()
  await expect(reply).toHaveValue('Second')
  await expect.poll(() => focusAt(page)).toBe('tack:Reply')
})

test('a modal closed and opened again holds the widget even with another modal open', async ({
  page,
}) => {
  await ready(page)
  await page.evaluate(() => (document.getElementById('native') as HTMLDialogElement).showModal())
  await page.evaluate(() => (document.getElementById('nested') as HTMLDialogElement).showModal())
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'nested' })
  await page.evaluate(() => (document.getElementById('native') as HTMLDialogElement).close())
  await expect.poll(() => hostParent(page)).toMatchObject({ parent: 'nested' })
  await page.evaluate(() => (document.getElementById('native') as HTMLDialogElement).showModal())
  await expect.poll(() => hostParent(page)).toEqual({ parent: 'native', last: true, inert: false })
})

test('a dialog opened with show() leaves the widget where it is', async ({ page }) => {
  await ready(page)
  await page.evaluate(() => (document.getElementById('native') as HTMLDialogElement).show())
  await expect(page.locator('#native')).toBeVisible()
  await page.waitForTimeout(100)
  expect(await hostParent(page)).toMatchObject({ parent: 'html' })
  await commentButton(page).click()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
})

test('a row whose element stays clipped after scrolling opens docked in the list', async ({
  page,
}) => {
  const project = await openWithReview(page, 'dialogs.html')
  const res = await apiClient(page.request, project, randomUUID()).post('/threads', {
    pageUrl: `${FIXTURES}/dialogs.html`,
    anchor: { selector: '#clipped', text: '', index: 0, offsetX: 10, offsetY: 50 },
    element: { text: 'Out past the edge', values: {}, markup: '' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'e2e',
    body: 'Cannot see this',
    authorName: 'Ben',
  })
  expect(res.status()).toBe(201)
  await page.reload()
  await expect(commentButton(page)).toBeVisible()
  await commentsButton(page).click()
  await list(page).getByRole('button', { name: /^Ben,/ }).click()
  await expect(list(page).locator('article.comment')).toHaveText(/Cannot see this/, {
    timeout: 3000,
  })
  await expect(list(page)).toContainText('This element is hidden right now.')
  await expect(threadCard(page)).toHaveCount(0)
})
