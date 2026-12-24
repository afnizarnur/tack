import { type APIRequestContext, expect, type Locator, type Page, test } from '@playwright/test'
import {
  apiClient,
  commentButton,
  FIXTURES,
  fixtureUrl,
  newProject,
  type Project,
  type Reviewer,
  reviewer,
  signInPage,
  tack,
} from './helpers'

type Person = Reviewer

const person = reviewer

const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const list = (page: Page) => tack(page).getByRole('dialog', { name: 'Comments' })
const comments = (page: Page) => card(page).locator('article.comment')
const replyField = (page: Page) => card(page).getByRole('textbox', { name: 'Reply' })
const composer = (page: Page) => tack(page).locator('.composer')
const composerField = (page: Page) =>
  tack(page).getByRole('textbox', { name: 'Comment', exact: true })
const pins = (page: Page) => tack(page).locator('.pin')
const pinBy = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: `Comment by ${name}` })
const statusLine = (page: Page) => tack(page).getByRole('status')
const UNREACHABLE = "Can't reach Tack. Retrying."
const DELETED = 'That comment was deleted.'

const GARDEN = '[data-testid="card-garden"]'
const PANEL = '[data-testid="panel"]'

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('element has no box')
  return box
}

async function openAs(page: Page, project: Project, who: Person | null, fixture = 'basic.html') {
  await signInPage(page, project, who)
  await page.goto(fixtureUrl(fixture, project))
  await expect(commentButton(page)).toBeVisible()
}

async function seedThread(
  request: APIRequestContext,
  project: Project,
  who: Person,
  options: { selector?: string; path?: string; body?: string } = {},
) {
  const res = await apiClient(request, project, who).post('/threads', {
    pageUrl: `${FIXTURES}${options.path ?? '/basic.html'}`,
    anchor: {
      selector: options.selector ?? GARDEN,
      text: '',
      index: 0,
      offsetX: 20,
      offsetY: 50,
    },
    element: { text: '', values: {}, markup: '' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'e2e',
    body: options.body ?? 'Too tight',
  })
  expect(res.status()).toBe(201)
  return (await res.json()) as { id: string; comments: { id: string }[] }
}

async function refreshOnFocus(page: Page) {
  await page.clock.runFor(6_000)
  const listed = page.waitForResponse(
    (r) => r.url().startsWith('http://localhost:8787/v1/threads?') && r.status() === 200,
  )
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await listed
}

async function openCardWithDraft(page: Page, author: string, draft: string) {
  await pinBy(page, author).click()
  await expect(comments(page)).toHaveCount(1)
  await replyField(page).fill(draft)
}

test('a comment from someone else appears without a reload', async ({ page }) => {
  await page.clock.install()
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  await expect(pins(page)).toHaveCount(0)
  await seedThread(page.request, project, person('Ben'))
  await refreshOnFocus(page)
  await expect(pinBy(page, 'Ben')).toBeVisible()
})

test("a reply from someone else appears in the open card and keeps the viewer's draft", async ({
  page,
}) => {
  await page.clock.install()
  const project = await newProject(page.request)
  const ben = person('Ben')
  const thread = await seedThread(page.request, project, ben)
  await openAs(page, project, person('Ann'))
  await openCardWithDraft(page, 'Ben', 'Half typed')
  const res = await apiClient(page.request, project, ben).post(`/threads/${thread.id}/comments`, {
    body: 'Fixed it',
  })
  expect(res.status()).toBe(201)
  await refreshOnFocus(page)
  await expect(comments(page)).toHaveCount(2)
  await expect(comments(page).nth(1)).toContainText('Fixed it')
  await expect(replyField(page)).toHaveValue('Half typed')
})

test('a thread resolved by someone else loses its pin, the open card shows it resolved', async ({
  page,
}) => {
  await page.clock.install()
  const project = await newProject(page.request)
  const ben = person('Ben')
  const thread = await seedThread(page.request, project, ben)
  await seedThread(page.request, project, person('Cleo'), {
    selector: '[data-testid="card-coffee"]',
  })
  await openAs(page, project, person('Ann'))
  await expect(pins(page)).toHaveCount(2)
  await openCardWithDraft(page, 'Ben', 'Not sent yet')
  const res = await apiClient(page.request, project, ben).post(`/threads/${thread.id}/resolve`, {})
  expect(res.status()).toBe(200)
  await refreshOnFocus(page)
  await expect(card(page).getByRole('button', { name: 'Reopen' })).toBeVisible()
  await expect(pins(page)).toHaveCount(1)
  await expect(replyField(page)).toHaveValue('Not sent yet')
})

test('a thread deleted by someone else closes the open card quietly', async ({ page }) => {
  await page.clock.install()
  const project = await newProject(page.request)
  const ben = person('Ben')
  const thread = await seedThread(page.request, project, ben)
  await openAs(page, project, person('Ann'))
  await pinBy(page, 'Ben').click()
  await expect(comments(page)).toHaveCount(1)
  const res = await apiClient(page.request, project, ben).delete(`/threads/${thread.id}`)
  expect(res.ok()).toBe(true)
  await refreshOnFocus(page)
  await expect(card(page)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(0)
  await expect(tack(page).getByRole('alert')).toHaveCount(0)
  await expect(statusLine(page)).toHaveCount(0)
})

test('a deleted thread with a typed reply says so and moves focus to the toolbar', async ({
  page,
}) => {
  await page.clock.install()
  const project = await newProject(page.request)
  const ben = person('Ben')
  const thread = await seedThread(page.request, project, ben)
  await openAs(page, project, person('Ann'))
  await pinBy(page, 'Ben').click()
  await replyField(page).click()
  await page.keyboard.type('About to reply')
  await expect(replyField(page)).toBeFocused()
  const res = await apiClient(page.request, project, ben).delete(`/threads/${thread.id}`)
  expect(res.ok()).toBe(true)
  await refreshOnFocus(page)
  await expect(card(page)).toHaveCount(0)
  await expect(statusLine(page)).toHaveText(DELETED)
  await expect(commentButton(page)).toBeFocused()
  await page.clock.runFor(5_900)
  await expect(statusLine(page)).toHaveText(DELETED)
  await page.clock.runFor(200)
  await expect(statusLine(page)).toHaveCount(0)
})

test('a deleted thread with a typed reply leaves focus in the page input', async ({ page }) => {
  await page.clock.install()
  const project = await newProject(page.request)
  const ben = person('Ben')
  const thread = await seedThread(page.request, project, ben)
  await openAs(page, project, person('Ann'))
  await openCardWithDraft(page, 'Ben', 'Typed but not sent')
  await page.locator('#name-input').focus()
  await page.keyboard.type('ab')
  const res = await apiClient(page.request, project, ben).delete(`/threads/${thread.id}`)
  expect(res.ok()).toBe(true)
  await refreshOnFocus(page)
  await expect(card(page)).toHaveCount(0)
  await expect(statusLine(page)).toHaveText(DELETED)
  await expect(page.locator('#name-input')).toBeFocused()
  await page.keyboard.type('cd')
  await expect(page.locator('#name-input')).toHaveValue('abcd')
})

test('a background change to an open card never takes focus from the list search', async ({
  page,
}) => {
  await page.clock.install()
  const project = await newProject(page.request)
  const ben = person('Ben')
  await seedThread(page.request, project, ben, { body: 'First' })
  const second = await seedThread(page.request, project, ben, { body: 'Second' })
  await seedThread(page.request, project, ben, { body: 'Third' })
  await openAs(page, project, person('Ann'))
  await tack(page).getByRole('button', { name: '3 comments' }).click()
  await expect(card(page).locator('.thread-item')).toHaveCount(3)
  await tack(page)
    .getByRole('button', { name: /^Comments(, \d+ open)?(, \d+ unread)?$/ })
    .click()
  const search = list(page).getByRole('textbox', { name: 'Search comments' })
  await search.click()
  await page.keyboard.type('ab')
  const res = await apiClient(page.request, project, ben).delete(`/threads/${second.id}`)
  expect(res.ok()).toBe(true)
  await refreshOnFocus(page)
  await expect(card(page).locator('.thread-item')).toHaveCount(2)
  await expect(search).toBeFocused()
  await page.keyboard.type('cd')
  await expect(search).toHaveValue('abcd')
  await expect(search).toBeFocused()
})

test('a draft composer survives a refresh', async ({ page }) => {
  await page.clock.install()
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  await commentButton(page).click()
  const box = await boxOf(page.locator(GARDEN))
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await composerField(page).fill('Still writing')
  await seedThread(page.request, project, person('Ben'), { selector: '[data-testid="card-books"]' })
  await refreshOnFocus(page)
  await expect(pinBy(page, 'Ben')).toBeVisible()
  await expect(composer(page)).toBeVisible()
  await expect(composerField(page)).toHaveValue('Still writing')
})

test('pins follow a client-side route change', async ({ page }) => {
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'), 'spa.html')
  await page.getByRole('link', { name: 'Route A' }).click()
  await expect(page).toHaveURL(`${FIXTURES}/spa/a`)
  await commentButton(page).click()
  const box = await boxOf(page.locator(PANEL))
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await composerField(page).fill('On route A')
  const posted = page.waitForResponse(
    (r) => r.url() === 'http://localhost:8787/v1/threads' && r.request().method() === 'POST',
  )
  await tack(page).getByRole('button', { name: 'Post' }).click()
  expect((await posted).status()).toBe(201)
  await expect(card(page)).toBeVisible()
  await replyField(page).fill('Draft on A')
  await expect(pins(page)).toHaveCount(1)

  await page.getByRole('link', { name: 'Route B' }).click()
  await expect(page.locator('#title')).toHaveText('/spa/b')
  await expect(pins(page)).toHaveCount(0)
  await expect(card(page)).toHaveCount(0)
  await tack(page)
    .getByRole('button', { name: /^Comments(, \d+ open)?(, \d+ unread)?$/ })
    .click()
  await expect(list(page).getByRole('heading', { name: 'Other pages' })).toBeVisible()
  await expect(list(page).getByRole('link', { name: /^Ann,/ })).toContainText('/spa/a')

  await page.goBack()
  await expect(page.locator('#title')).toHaveText('/spa/a')
  await expect(pins(page)).toHaveCount(1)
  await expect(list(page)).toBeVisible()
  await expect(list(page).getByRole('heading', { name: 'Other pages' })).toHaveCount(0)
  await pinBy(page, 'Ann').click()
  await expect(replyField(page)).toHaveValue('Draft on A')
})

test('a hash or tracking change on the same page closes nothing', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), { selector: PANEL, path: '/spa/a' })
  await openAs(page, project, person('Ann'), 'spa.html')
  await page.getByRole('link', { name: 'Route A' }).click()
  await openCardWithDraft(page, 'Ben', 'Keep me')
  await page.evaluate(() => history.pushState({}, '', '/spa/a?utm_source=x'))
  await page.evaluate(() => {
    location.hash = 'details'
  })
  await expect(page).toHaveURL(`${FIXTURES}/spa/a?utm_source=x#details`)
  await page.waitForTimeout(1_200)
  await expect(card(page)).toBeVisible()
  await expect(replyField(page)).toHaveValue('Keep me')
  await expect(pins(page)).toHaveCount(1)
})

const SHARED = '[data-testid="shared"]'
const stateButton = (page: Page, name: string) =>
  page.getByRole('button', { name: `State ${name}` })

test('a pin shows only on the state it was left on, and its thread closes on a switch', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const thread = await seedThread(page.request, project, person('Ben'), {
    selector: SHARED,
    path: '/states.html?state=a',
  })
  await openAs(page, project, person('Ann'), 'states.html')
  await expect(pins(page)).toHaveCount(0)
  await stateButton(page, 'A').click()
  await openCardWithDraft(page, 'Ben', 'Half typed')

  await page.evaluate(() => history.pushState({}, '', '/states.html?state=b'))
  await expect(card(page)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(0)
  await tack(page)
    .getByRole('button', { name: /^Comments/ })
    .click()
  await expect(list(page).getByRole('heading', { name: 'Other states' })).toBeVisible()
  const row = list(page).getByRole('link', { name: /^Ben,/ })
  await expect(row).toContainText('state=a')
  await expect(row).toHaveAttribute('href', `${FIXTURES}/states.html?state=a&tack=${thread.id}`)

  await stateButton(page, 'A').click()
  await expect(list(page).getByRole('heading', { name: 'Other states' })).toHaveCount(0)
  await pinBy(page, 'Ben').click()
  await expect(replyField(page)).toHaveValue('Half typed')
})

test('an unsent comment stays open across a state switch and saves where it was picked', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'), 'states.html')
  await stateButton(page, 'A').click()
  await commentButton(page).click()
  const box = await boxOf(page.locator(SHARED))
  await page.mouse.click(box.x + 10, box.y + 10)
  await composerField(page).fill('About state a')
  await page.evaluate(() => history.pushState({}, '', '/states.html?state=b'))
  await page.waitForTimeout(700)
  await expect(composerField(page)).toHaveValue('About state a')
  const posted = page.waitForResponse(
    (r) => r.url() === 'http://localhost:8787/v1/threads' && r.request().method() === 'POST',
  )
  await tack(page).getByRole('button', { name: 'Post' }).click()
  const saved = (await (await posted).json()) as { pageUrl: string }
  expect(new URL(saved.pageUrl).searchParams.get('state')).toBe('a')
  await expect(pins(page)).toHaveCount(0)
})

test('an unreachable api shows one quiet line only after two failures, and clears', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.install()
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  let aborted = 0
  const abort = async (route: import('@playwright/test').Route) => {
    aborted++
    await route.abort()
  }
  await page.route('**/v1/**', abort)
  await page.clock.runFor(6_000)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect.poll(() => aborted).toBe(1)
  await page.clock.runFor(200)
  await expect(statusLine(page)).toHaveCount(0)
  await expect(commentButton(page)).toBeEnabled()

  await page.clock.runFor(31_000)
  await expect.poll(() => aborted).toBe(2)
  await expect(tack(page).getByText(UNREACHABLE)).toBeVisible()
  await expect(statusLine(page)).toHaveText(UNREACHABLE)
  expect(await statusLine(page).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none')
  const line = await boxOf(statusLine(page))
  const bar = await boxOf(tack(page).getByRole('toolbar', { name: 'Tack' }))
  expect(line.y + line.height).toBeLessThanOrEqual(bar.y)

  await page.unroute('**/v1/**', abort)
  const recovered = page.waitForResponse(
    (r) => r.url().startsWith('http://localhost:8787/v1/threads?') && r.status() === 200,
  )
  await page.clock.runFor(65_000)
  await recovered
  await expect(statusLine(page)).toHaveCount(0)
  expect(aborted).toBe(2)
  expect(errors).toEqual([])
  expect(await page.evaluate(() => (window as unknown as { __errors: string[] }).__errors)).toEqual(
    [],
  )
})

test('a pause removes the widget, and it is back on the next visit', async ({ page }) => {
  await page.clock.install()
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  await page.route('**/v1/**', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'space_paused' }),
    }),
  )
  await page.clock.runFor(6_000)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(tack(page)).toHaveCount(0)

  await page.unroute('**/v1/**')
  await page.goto(`${FIXTURES}/basic.html?tack-key=${project.key}`)
  await expect(commentButton(page)).toBeVisible()
})

test('a replaced review code removes the widget and forgets the code', async ({ page }) => {
  await page.clock.install()
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/v1/')) requests.push(r.url())
  })
  await page.route('**/v1/**', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'review_code_required' }),
    }),
  )
  await page.clock.runFor(6_000)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(tack(page)).toHaveCount(0)
  expect(
    await page.evaluate((key) => localStorage.getItem(`tack:review:${key}`), project.key),
  ).toBeNull()
  expect(requests).toHaveLength(1)
  await page.clock.runFor(60_000)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.clock.runFor(200)
  expect(requests).toHaveLength(1)

  await page.goto(`${FIXTURES}/basic.html?tack-key=${project.key}`)
  await page.waitForLoadState('load')
  await page.clock.runFor(500)
  await expect(tack(page)).toHaveCount(0)
  expect(requests).toHaveLength(1)
  expect(await page.evaluate(() => (window as unknown as { __errors: string[] }).__errors)).toEqual(
    [],
  )
})

test("the page's own history methods stay native", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>
    w.__push = history.pushState
    w.__replace = history.replaceState
  })
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  await expect(pins(page)).toHaveCount(0)
  const same = await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>
    return {
      push: history.pushState === w.__push,
      replace: history.replaceState === w.__replace,
      own: Object.hasOwn(history, 'pushState') || Object.hasOwn(history, 'replaceState'),
      native: /\[native code\]/.test(Function.prototype.toString.call(history.pushState)),
    }
  })
  expect(same).toEqual({ push: true, replace: true, own: false, native: true })
})

const pageFocus = (page: Page) => page.evaluate(() => document.activeElement?.id ?? null)

for (const change of ['resolved', 'deleted'] as const) {
  test(`a thread ${change} by someone else leaves focus in the page`, async ({ page }) => {
    await page.clock.install()
    const project = await newProject(page.request)
    const ben = person('Ben')
    const thread = await seedThread(page.request, project, ben)
    await openAs(page, project, person('Ann'))
    await pinBy(page, 'Ben').click()
    await expect(comments(page)).toHaveCount(1)
    await page.locator('#name-input').focus()
    await page.keyboard.type('ab')
    const res =
      change === 'resolved'
        ? await apiClient(page.request, project, ben).post(`/threads/${thread.id}/resolve`, {})
        : await apiClient(page.request, project, ben).delete(`/threads/${thread.id}`)
    expect(res.ok()).toBe(true)
    await refreshOnFocus(page)
    if (change === 'resolved') {
      await expect(card(page).getByRole('button', { name: 'Reopen' })).toBeVisible()
    } else {
      await expect(card(page)).toHaveCount(0)
    }
    expect(await pageFocus(page)).toBe('name-input')
    await page.keyboard.type('cd')
    await expect(page.locator('#name-input')).toHaveValue('abcd')
  })
}

test('a render crash removes the widget and leaves the page as it was', async ({ page }) => {
  const errors: string[] = []
  const warnings: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'warning' && m.text().startsWith('[tack]')) warnings.push(m.text())
  })
  await page.clock.install()
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'))
  await openAs(page, project, person('Ann'))
  await pinBy(page, 'Ben').click()
  await expect(card(page)).toBeVisible()
  await page.mouse.click(5, 5)
  const client = apiClient(page.request, project)
  const listed = await (await client.get('/threads?status=all&limit=500')).json()
  const broken = (thread: { createdBy: unknown }) => ({ ...thread, createdBy: null })
  const badList = { threads: listed.threads.map(broken) }
  const badDetail = broken(await (await client.get(`/threads/${listed.threads[0].id}`)).json())
  await page.route('**/v1/threads**', (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const isList = new URL(route.request().url()).pathname === '/v1/threads'
    return route.fulfill({ json: isList ? badList : badDetail })
  })
  await refreshOnFocus(page)
  await expect(tack(page)).toHaveCount(0)
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/v1/')) requests.push(r.url())
  })
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => (window as unknown as { __keys: string[] }).__keys)).toContain(
    'Escape',
  )
  await page.clock.runFor(60_000)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.clock.runFor(200)
  expect(requests).toEqual([])
  expect(warnings).toHaveLength(1)
  expect(errors).toEqual([])
  expect(
    await page.evaluate((key) => localStorage.getItem(`tack:review:${key}`), project.key),
  ).toBe(project.reviewCode)
})

test('a route change made while boot is in flight is the page the pins follow', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), {
    selector: PANEL,
    path: '/spa/dashboard',
  })
  await seedThread(page.request, project, person('Cleo'), { selector: PANEL, path: '/spa.html' })
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let requested = () => {}
  const bootRequested = new Promise<void>((resolve) => {
    requested = resolve
  })
  await page.route('**/v1/boot', async (route) => {
    requested()
    await gate
    await route.continue()
  })
  await page.goto(fixtureUrl('spa.html', project))
  await bootRequested
  await page.evaluate(() => history.replaceState({}, '', '/spa/dashboard'))
  release()
  await expect(commentButton(page)).toBeVisible()
  await expect(pinBy(page, 'Ben')).toBeVisible()
  await expect(pins(page)).toHaveCount(1)
  await tack(page)
    .getByRole('button', { name: /^Comments(, \d+ open)?(, \d+ unread)?$/ })
    .click()
  await expect(list(page).getByRole('heading', { name: 'Other pages' })).toBeVisible()
  await expect(list(page).getByRole('link', { name: /^Cleo,/ })).toContainText('/spa.html')
})

test('an unchanged refresh never blanks or refetches the rows of an open cluster', async ({
  page,
}) => {
  await page.clock.install()
  const project = await newProject(page.request)
  const ben = person('Ben')
  const first = await seedThread(page.request, project, ben, { body: 'First note' })
  const second = await seedThread(page.request, project, ben, { body: 'Second note' })
  await openAs(page, project, person('Ann'))
  await tack(page).getByRole('button', { name: '2 comments' }).click()
  const excerpts = card(page).locator('.row-excerpt')
  await expect(excerpts).toHaveText(['First note', 'Second note'])
  await page.evaluate(() => {
    const root = document.querySelector('tack-root')?.shadowRoot as ShadowRoot
    const w = window as unknown as { __blank: number }
    w.__blank = 0
    const check = () => {
      for (const el of root.querySelectorAll('.row-excerpt')) {
        if (el.textContent === '…') w.__blank++
      }
    }
    new MutationObserver(check).observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
    })
  })
  const detailRequests: string[] = []
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname
    if (path === `/v1/threads/${first.id}` || path === `/v1/threads/${second.id}`) {
      detailRequests.push(path)
    }
  })
  for (let round = 0; round < 2; round++) {
    const listed = page.waitForResponse(
      (r) => r.url().startsWith('http://localhost:8787/v1/threads?') && r.status() === 200,
    )
    await page.clock.runFor(31_000)
    await listed
    await page.clock.runFor(100)
  }
  await expect(excerpts).toHaveText(['First note', 'Second note'])
  expect(await page.evaluate(() => (window as unknown as { __blank: number }).__blank)).toBe(0)
  expect(detailRequests).toEqual([])
})

test('a background change to an open cluster never takes focus from a list row', async ({
  page,
}) => {
  await page.clock.install()
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), { body: 'From Ben' })
  const cleo = person('Cleo')
  const gone = await seedThread(page.request, project, cleo, { body: 'From Cleo' })
  await seedThread(page.request, project, person('Dee'), { body: 'From Dee' })
  await seedThread(page.request, project, person('Eve'), {
    selector: '[data-testid="card-private"]',
    body: 'Elsewhere',
  })
  await openAs(page, project, person('Ann'))
  await tack(page).getByRole('button', { name: '3 comments' }).click()
  await expect(card(page).locator('.thread-item')).toHaveCount(3)
  await tack(page)
    .getByRole('button', { name: /^Comments(, \d+ open)?(, \d+ unread)?$/ })
    .click()
  const row = list(page).getByRole('button', { name: /^Ben,/ })
  await row.focus()
  await expect(row).toBeFocused()
  const res = await apiClient(page.request, project, cleo).delete(`/threads/${gone.id}`)
  expect(res.ok()).toBe(true)
  await refreshOnFocus(page)
  await expect(card(page).locator('.thread-item')).toHaveCount(2)
  await page.clock.runFor(100)
  await expect(row).toBeFocused()

  await pinBy(page, 'Eve').click()
  await expect(card(page)).toBeFocused()
})

async function watchBlankRows(page: Page) {
  await page.evaluate(() => {
    const root = document.querySelector('tack-root')?.shadowRoot as ShadowRoot
    const w = window as unknown as { __blank: number }
    w.__blank = 0
    new MutationObserver(() => {
      for (const el of root.querySelectorAll('.row-excerpt')) {
        if (el.textContent === '…') w.__blank++
      }
    }).observe(root, { subtree: true, childList: true, characterData: true })
  })
  return () => page.evaluate(() => (window as unknown as { __blank: number }).__blank)
}

async function timedRefresh(page: Page) {
  const listed = page.waitForResponse(
    (r) => r.url().startsWith('http://localhost:8787/v1/threads?') && r.status() === 200,
  )
  await page.clock.runFor(31_000)
  await listed
}

test('a failed refetch keeps the old row with Retry, and the next refresh brings the change', async ({
  page,
}) => {
  await page.clock.install()
  const project = await newProject(page.request)
  const ben = person('Ben')
  await seedThread(page.request, project, ben, { body: 'First note' })
  const second = await seedThread(page.request, project, ben, { body: 'Second note' })
  await openAs(page, project, person('Ann'))
  await tack(page).getByRole('button', { name: '2 comments' }).click()
  const excerpts = card(page).locator('.row-excerpt')
  await expect(excerpts).toHaveText(['First note', 'Second note'])
  const blanks = await watchBlankRows(page)
  let attempts = 0
  await page.route(`**/v1/threads/${second.id}`, (route) => {
    attempts++
    return attempts === 1 ? route.abort() : route.continue()
  })
  const res = await apiClient(page.request, project, ben).patch(
    `/comments/${second.comments[0].id}`,
    { body: 'Second note, edited' },
  )
  expect(res.ok()).toBe(true)
  await timedRefresh(page)
  await expect.poll(() => attempts).toBe(1)
  const retry = card(page).getByRole('button', { name: 'Retry' })
  await expect(retry).toBeVisible()
  await expect(excerpts).toHaveText(['First note', 'Second note'])
  await timedRefresh(page)
  await expect(excerpts).toHaveText(['First note', 'Second note, edited'])
  await expect(retry).toHaveCount(0)
  expect(attempts).toBe(2)
  expect(await blanks()).toBe(0)
})

test('Back from a thread in a cluster shows a member that changed meanwhile', async ({ page }) => {
  await page.clock.install()
  const project = await newProject(page.request)
  const ben = person('Ben')
  await seedThread(page.request, project, ben, { body: 'First note' })
  const second = await seedThread(page.request, project, ben, { body: 'Second note' })
  await openAs(page, project, person('Ann'))
  await tack(page).getByRole('button', { name: '2 comments' }).click()
  const excerpts = card(page).locator('.row-excerpt')
  await expect(excerpts).toHaveText(['First note', 'Second note'])
  await card(page).locator('.thread-row').first().click()
  await expect(comments(page)).toHaveCount(1)
  const res = await apiClient(page.request, project, ben).patch(
    `/comments/${second.comments[0].id}`,
    { body: 'Second note, edited' },
  )
  expect(res.ok()).toBe(true)
  await timedRefresh(page)
  await card(page).getByRole('button', { name: 'Back' }).click()
  await expect(excerpts).toHaveText(['First note', 'Second note, edited'])
})
