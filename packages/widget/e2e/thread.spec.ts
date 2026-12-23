import { randomUUID } from 'node:crypto'
import {
  type APIRequestContext,
  type Browser,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test'
import { personColor } from '../src/people'
import {
  apiClient,
  commentButton,
  FIXTURES,
  fixtureUrl,
  newProject,
  type Project,
  tack,
} from './helpers'

type Person = { device: ReturnType<typeof randomUUID>; name: string | null }

const person = (name: string | null): Person => ({ device: randomUUID(), name })

const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const comments = (page: Page) => card(page).locator('article.comment')
const replyField = (page: Page) => card(page).getByRole('textbox', { name: 'Reply' })
const nameField = (page: Page) => card(page).getByRole('textbox', { name: 'Your name' })
const sendButton = (page: Page) => card(page).getByRole('button', { name: 'Send' })
const errorLine = (page: Page) => card(page).getByRole('alert')
const pinBy = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: `Comment by ${name}` })

const GARDEN = '[data-testid="card-garden"]'

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('element has no box')
  return box
}

async function settled(page: Page) {
  await card(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
}

async function openAs(page: Page, project: Project, who: Person, fixture = 'basic.html') {
  await page.addInitScript(
    ({ device, name }) => {
      localStorage.setItem('tack:device', device)
      if (name) localStorage.setItem('tack:name', name)
    },
    { device: who.device, name: who.name },
  )
  await page.goto(fixtureUrl(fixture, project))
  await expect(commentButton(page)).toBeVisible()
}

async function contextFor(browser: Browser, project: Project, who: Person, fixture = 'basic.html') {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await openAs(page, project, who, fixture)
  return { context, page }
}

async function seedThread(
  request: APIRequestContext,
  project: Project,
  who: Person,
  options: {
    selector?: string
    body?: string
    path?: string
    offsetX?: number
    offsetY?: number
  } = {},
) {
  const res = await apiClient(request, project, who.device).post('/threads', {
    pageUrl: `${FIXTURES}${options.path ?? '/basic.html'}`,
    anchor: {
      selector: options.selector ?? GARDEN,
      text: '',
      index: 0,
      offsetX: options.offsetX ?? 20,
      offsetY: options.offsetY ?? 50,
    },
    element: { text: '', values: {}, markup: '' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'e2e',
    body: options.body ?? 'Too tight',
    authorName: who.name ?? 'Someone',
  })
  expect(res.status()).toBe(201)
  return (await res.json()) as {
    id: string
    lastActivityAt: number
    createdBy: { id: string }
    comments: { id: string }[]
  }
}

async function seedReply(
  request: APIRequestContext,
  project: Project,
  who: Person,
  threadId: string,
  body: string,
) {
  const res = await apiClient(request, project, who.device).post(`/threads/${threadId}/comments`, {
    body,
    authorName: who.name ?? 'Someone',
  })
  expect(res.status()).toBe(201)
}

async function getThread(request: APIRequestContext, project: Project, id: string) {
  const res = await apiClient(request, project).get(`/threads/${id}`)
  return {
    status: res.status(),
    body: (res.ok() ? await res.json() : null) as {
      status: string
      lastActivityAt: number
      resolvedBy: { name: string } | null
      events: { type: string }[]
    } | null,
  }
}

async function sendReply(page: Page, body: string) {
  await replyField(page).fill(body)
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/comments') && r.request().method() === 'POST',
  )
  await sendButton(page).click()
  return response
}

const unmarked = 'rgba(0, 0, 0, 0)'

function channels(colour: string): number[] {
  const srgb = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(colour)
  if (srgb) return srgb.slice(1, 4).map((v) => Math.round(Number(v) * 255))
  const rgb = /rgba?\((\d+), (\d+), (\d+)/.exec(colour)
  if (rgb) return rgb.slice(1, 4).map(Number)
  return [Number.NaN, Number.NaN, Number.NaN]
}

async function expectViewerTint(chip: Locator, viewerId: string) {
  const n = Number.parseInt(personColor(viewerId).slice(1), 16)
  const want = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  await chip.page().mouse.move(1, 1)
  for (const property of ['border-top-color', 'background-color']) {
    await expect
      .poll(
        async () => {
          const value = await chip.evaluate(
            (el, p) => getComputedStyle(el).getPropertyValue(p),
            property,
          )
          const off = channels(value).map((c, i) => Math.abs(c - want[i]))
          return Math.max(...off)
        },
        { message: property },
      )
      .toBeLessThanOrEqual(1)
  }
}

test('reply, edit, delete, resolve and reopen', async ({ browser, page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const thread = await seedThread(page.request, project, ann, { body: 'Too tight' })
  const ben = await contextFor(browser, project, person(null))
  try {
    const b = ben.page
    await pinBy(b, 'Ann').click()
    await expect(card(b)).toBeVisible()
    await expect(comments(b)).toHaveCount(1)
    await nameField(b).fill('Ben')
    expect((await sendReply(b, 'Agree')).status()).toBe(201)
    await expect(comments(b)).toHaveCount(2)
    await expect(comments(b).nth(1)).toContainText('Agree')
    await expect(replyField(b)).toHaveValue('')

    await openAs(page, project, ann)
    await pinBy(page, 'Ann').click()
    await expect(comments(page)).toHaveCount(2)
    await expect(comments(page).nth(1)).toContainText('Ben')
    await expect(comments(page).nth(1).getByRole('button', { name: 'Edit' })).toHaveCount(0)
    await expect(comments(page).nth(0).getByRole('button', { name: 'Edit' })).toHaveCount(1)

    const mine = comments(b).nth(1)
    await mine.hover()
    await mine.getByRole('button', { name: 'Edit' }).click()
    await card(b).getByRole('textbox', { name: 'Edit comment' }).fill('Agreed')
    await card(b).getByRole('button', { name: 'Save' }).click()
    await expect(mine.locator('.comment-body')).toHaveText('Agreed')
    await expect(mine.getByText('edited', { exact: true })).toBeVisible()

    await mine.hover()
    await mine.getByRole('button', { name: 'Delete' }).click()
    await expect(card(b).getByText('Delete this comment?')).toBeVisible()
    await card(b).getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(comments(b)).toHaveCount(1)

    await expect(card(b).getByRole('button', { name: 'History' })).toHaveCount(0)

    await card(b).getByRole('button', { name: 'Resolve' }).click()
    await expect(card(b)).toHaveCount(0)
    await expect(pinBy(b, 'Ann')).toHaveCount(0)
    await page.reload()
    await expect(commentButton(page)).toBeVisible()
    await expect(pinBy(page, 'Ann')).toHaveCount(0)
    const after = await getThread(page.request, project, thread.id)
    expect(after.body?.events.map((e) => e.type)).toEqual([
      'created',
      'replied',
      'edited',
      'deleted',
      'resolved',
    ])
  } finally {
    await ben.context.close()
  }
})

test("react, see someone else's reaction, and take yours back", async ({ browser, page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const thread = await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await comments(page).first().hover()
  await card(page).getByRole('button', { name: 'Add reaction' }).click()
  const put = page.waitForResponse(
    (r) => r.url().endsWith('/reactions') && r.request().method() === 'PUT',
  )
  await card(page).getByRole('button', { name: '👍', exact: true }).click()
  expect((await put).status()).toBe(200)
  const annChip = card(page).getByRole('button', { name: '👍 1, you reacted' })
  await expect(annChip).toBeVisible()
  await expect(annChip).not.toHaveCSS('border-top-color', unmarked)
  await expectViewerTint(annChip, thread.createdBy.id)
  const seenBefore = await page.evaluate(
    (key) => localStorage.getItem(`tack:seen:${key}`),
    project.key,
  )
  expect(JSON.parse(seenBefore ?? '{}')[thread.id]).toBe(thread.lastActivityAt)

  const ben = await contextFor(browser, project, person('Ben'))
  try {
    const b = ben.page
    await pinBy(b, 'Ann').click()
    const benChip = card(b).getByRole('button', { name: '👍 1', exact: true })
    await expect(benChip).toBeVisible()
    await expect(benChip).toHaveCSS('border-top-color', unmarked)
    await benChip.click()
    await expect(card(b).getByRole('button', { name: '👍 2, you reacted' })).toBeVisible()
    await expect
      .poll(async () => (await getThread(page.request, project, thread.id)).body?.lastActivityAt)
      .toBe(thread.lastActivityAt)

    await page.reload()
    await pinBy(page, 'Ann').click()
    const both = card(page).getByRole('button', { name: '👍 2, you reacted' })
    await expect(both).toBeVisible()
    await both.click()
    const left = card(page).getByRole('button', { name: '👍 1', exact: true })
    await expect(left).toBeVisible()
    await expect(left).toHaveCSS('border-top-color', unmarked)
    await left.hover()
    await expect(card(page).getByRole('tooltip')).toHaveText('Ben')
  } finally {
    await ben.context.close()
  }
})

test('a failed reaction rolls back, and focus shows who reacted', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const ben = person('Ben')
  const thread = await seedThread(page.request, project, ann)
  const commentId = thread.comments[0].id
  for (const who of [ann, ben]) {
    const res = await apiClient(page.request, project, who.device).put(
      `/comments/${commentId}/reactions`,
      {
        emoji: '🎉',
        authorName: who.name,
      },
    )
    expect(res.status()).toBe(200)
  }
  await openAs(page, project, person('Cat'))
  await pinBy(page, 'Ann').click()
  const party = card(page).getByRole('button', { name: '🎉 2', exact: true })
  await expect(party).toBeVisible()
  for (let i = 0; i < 10 && (await focusedLabel(page)) !== '🎉 2'; i++) {
    await page.keyboard.press('Tab')
  }
  await expect(party).toBeFocused()
  await expect(card(page).getByRole('tooltip')).toBeVisible()
  await expect(card(page).getByRole('tooltip')).toHaveText('Ann, Ben')

  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/v1/comments/*/reactions', async (route) => {
    await held
    await route.abort()
  })
  await party.click()
  await expect(card(page).getByRole('button', { name: '🎉 3, you reacted' })).toBeVisible()
  release()
  await expect(card(page).getByRole('button', { name: '🎉 2', exact: true })).toBeVisible()
  await expect(errorLine(page)).toHaveText("Couldn't save. Try again.")
})

test('a reply refused for the address names the origin', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await page.route('**/v1/threads/*/comments', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 403, json: { error: 'origin_not_allowed' } })
      : route.continue(),
  )
  await pinBy(page, 'Ann').click()
  await replyField(page).fill('Blocked')
  await sendButton(page).click()
  await expect(errorLine(page)).toHaveText(
    "Comments can't be saved from this address. Ask the project owner to add http://localhost:4173 to the project.",
  )
  await expect(replyField(page)).toHaveValue('Blocked')
})

test('a failed save keeps the typed text', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await page.route('**/v1/threads/*/comments', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue(),
  )
  await pinBy(page, 'Ann').click()
  await replyField(page).fill('Keep me')
  await sendButton(page).click()
  await expect(errorLine(page)).toHaveText("Couldn't save. Try again.")
  await expect(replyField(page)).toHaveValue('Keep me')
  await expect(comments(page)).toHaveCount(1)
})

const focusedLabel = (page: Page) =>
  page.evaluate(() => {
    const active = document.querySelector('tack-root')?.shadowRoot?.activeElement
    return active?.getAttribute('aria-label') ?? null
  })

test('escape closes the card and focus returns to the pin', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await expect(card(page)).toBeVisible()
  expect(await focusedLabel(page)).toBe('Comment thread')
  await expect(pinBy(page, 'Ann')).toHaveAttribute('aria-expanded', 'true')
  await expect(pinBy(page, 'Ann').locator('.avatar')).toHaveCSS('transform', /matrix\(1\.08/)
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  expect(await focusedLabel(page)).toMatch(/^Comment by Ann/)
  await expect(pinBy(page, 'Ann')).toHaveAttribute('aria-expanded', 'false')
})

test('escape with the edit form open cancels the edit and keeps the card', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann, { body: 'Original' })
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await comments(page).first().hover()
  await comments(page).first().getByRole('button', { name: 'Edit' }).click()
  const editor = card(page).getByRole('textbox', { name: 'Edit comment' })
  await editor.fill('Changed my mind')
  await editor.press('Escape')
  await expect(editor).toHaveCount(0)
  await expect(card(page)).toBeVisible()
  await expect(comments(page).first().locator('.comment-body')).toHaveText('Original')
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
})

test('the same pin toggles the card, another pin switches, comment mode closes it', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const ben = person('Ben')
  await seedThread(page.request, project, ann, { body: 'About the garden' })
  await seedThread(page.request, project, ben, {
    selector: '[data-testid="card-books"]',
    body: 'About the books',
  })
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await expect(comments(page).first()).toContainText('About the garden')
  await pinBy(page, 'Ann').click()
  await expect(card(page)).toHaveCount(0)
  await pinBy(page, 'Ann').click()
  await expect(card(page)).toBeVisible()
  await pinBy(page, 'Ben').click()
  await expect(card(page)).toHaveCount(1)
  await expect(comments(page).first()).toContainText('About the books')
  await expect(pinBy(page, 'Ben')).toHaveAttribute('aria-expanded', 'true')
  await expect(pinBy(page, 'Ann')).toHaveAttribute('aria-expanded', 'false')
  await commentButton(page).click()
  await expect(card(page)).toHaveCount(0)
})

test('a cluster pin lists its threads and Back returns to the list', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const ben = person('Ben')
  await seedThread(page.request, project, ann, {
    path: '/pins.html',
    selector: '#near-a',
    body: 'Left square',
  })
  await seedThread(page.request, project, ben, {
    path: '/pins.html',
    selector: '#near-b',
    body: 'Right square',
  })
  await openAs(page, project, ann, 'pins.html')
  const cluster = tack(page).getByRole('button', { name: '2 comments' })
  await cluster.click()
  await expect(card(page)).toBeVisible()
  const rows = card(page).locator('.thread-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('Ann')
  await expect(rows.nth(0)).toContainText('Left square')
  await expect(rows.nth(1)).toContainText('Right square')
  await rows.nth(1).click()
  await expect(comments(page).first()).toContainText('Right square')
  await card(page).getByRole('button', { name: 'Back' }).click()
  await expect(card(page).locator('.thread-row')).toHaveCount(2)
  await cluster.click()
  await expect(card(page)).toHaveCount(0)
})

test('the card sits beside its element, not over it', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await expect(comments(page)).toHaveCount(1)
  await settled(page)
  const c = await boxOf(card(page))
  const el = await boxOf(page.locator(GARDEN))
  const overlaps =
    c.x < el.x + el.width && c.x + c.width > el.x && c.y < el.y + el.height && c.y + c.height > el.y
  expect(overlaps).toBe(false)
  expect(c.width).toBe(300)
  expect(c.x + c.width).toBeLessThanOrEqual(1280)
  expect(c.y + c.height).toBeLessThanOrEqual(800)
})

test('the card stays where it was when its element disappears', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await expect(comments(page)).toHaveCount(1)
  await settled(page)
  const before = await boxOf(card(page))
  await page.evaluate((selector) => document.querySelector(selector)?.remove(), GARDEN)
  await expect(pinBy(page, 'Ann')).toHaveCount(0)
  await expect(card(page)).toBeVisible()
  const after = await boxOf(card(page))
  expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1)
})

test('comment text is never markup and only web links are links', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const body =
    '<b>bold</b><img src=x onerror=alert(1)>\nSee https://example.com/page and javascript:alert(2)'
  await seedThread(page.request, project, ann, { body })
  const dialogs: string[] = []
  page.on('dialog', (d) => {
    dialogs.push(d.message())
    void d.dismiss()
  })
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  const text = comments(page).first().locator('.comment-body')
  await expect(text).toHaveText(body)
  await expect(text.locator('b, img')).toHaveCount(0)
  const links = text.locator('a')
  await expect(links).toHaveCount(1)
  await expect(links).toHaveAttribute('href', 'https://example.com/page')
  await expect(links).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(links).toHaveAttribute('target', '_blank')
  await expect(text).toHaveCSS('white-space', 'pre-wrap')
  expect(dialogs).toEqual([])
})

test('a long unbroken word wraps inside the card', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann, { body: 'w'.repeat(3000) })
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  const text = comments(page).first().locator('.comment-body')
  await expect(text).toBeVisible()
  await settled(page)
  const sizes = await text.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }))
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.client)
  expect((await boxOf(card(page))).width).toBe(300)
  const scroller = card(page).locator('.thread-scroll')
  const across = await scroller.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(across).toBeLessThanOrEqual(0)
})

test('many comments scroll inside the card, opening at the newest', async ({ page }) => {
  test.setTimeout(60_000)
  const project = await newProject(page.request)
  const ann = person('Ann')
  const thread = await seedThread(page.request, project, ann, { body: 'Comment 1' })
  for (let i = 2; i <= 40; i++)
    await seedReply(page.request, project, ann, thread.id, `Comment ${i}`)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await expect(comments(page)).toHaveCount(40)
  const box = await boxOf(card(page))
  expect(box.height).toBeLessThanOrEqual(800 * 0.7 + 1)
  const scroller = card(page).locator('.thread-scroll')
  await expect
    .poll(() => scroller.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
    .toBeLessThanOrEqual(1)
  expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  await expect(comments(page).last()).toBeInViewport()
  await expect(comments(page).first()).not.toBeInViewport()
})

test('a reply with no saved name asks for the name once', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ann'))
  await openAs(page, project, person(null))
  await pinBy(page, 'Ann').click()
  await expect(nameField(page)).toBeVisible()
  await nameField(page).fill('Ben')
  expect((await sendReply(page, 'First reply')).status()).toBe(201)
  await expect(nameField(page)).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('tack:name'))).toBe('Ben')
  expect((await sendReply(page, 'Second reply')).status()).toBe(201)
  await expect(comments(page)).toHaveCount(3)
  await expect(comments(page).nth(2)).toContainText('Ben')
  await page.reload()
  await pinBy(page, 'Ann').click()
  await expect(comments(page)).toHaveCount(3)
  await expect(nameField(page)).toHaveCount(0)
})

test('resolving as a second person with no saved name asks for the name', async ({ page }) => {
  const project = await newProject(page.request)
  const thread = await seedThread(page.request, project, person('Ann'))
  await openAs(page, project, person(null))
  const resolves: string[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('/resolve')) resolves.push(r.url())
  })
  await pinBy(page, 'Ann').click()
  await card(page).getByRole('button', { name: 'Resolve' }).click()
  await expect(nameField(page)).toBeFocused()
  await expect(card(page).getByText('Add your name to continue.')).toBeVisible()
  expect(resolves).toEqual([])
  await nameField(page).fill('Ben')
  await nameField(page).press('Enter')
  await expect(card(page)).toHaveCount(0)
  await expect(pinBy(page, 'Ann')).toHaveCount(0)
  const after = await getThread(page.request, project, thread.id)
  expect(after.body?.status).toBe('resolved')
  expect(after.body?.resolvedBy?.name).toBe('Ben')
})

test('a reply to a thread deleted elsewhere closes the card and removes the pin', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const thread = await seedThread(page.request, project, ann)
  await openAs(page, project, person('Ben'))
  await pinBy(page, 'Ann').click()
  await expect(comments(page)).toHaveCount(1)
  const gone = await apiClient(page.request, project, ann.device).delete(`/threads/${thread.id}`)
  expect(gone.status()).toBe(204)
  await replyField(page).fill('Anyone there?')
  await sendButton(page).click()
  await expect(card(page)).toHaveCount(0)
  await expect(pinBy(page, 'Ann')).toHaveCount(0)
  await expect(tack(page).getByRole('status')).toHaveCount(0)
})

test('resolving a thread someone else just resolved shows Reopen', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const thread = await seedThread(page.request, project, ann)
  await openAs(page, project, person('Ben'))
  await pinBy(page, 'Ann').click()
  await expect(comments(page)).toHaveCount(1)
  const res = await apiClient(page.request, project, ann.device).post(
    `/threads/${thread.id}/resolve`,
    {},
  )
  expect(res.status()).toBe(200)
  await card(page).getByRole('button', { name: 'Resolve' }).click()
  await expect(card(page).getByRole('button', { name: 'Reopen' })).toBeVisible()
  await expect(card(page)).toBeVisible()
  await expect(errorLine(page)).toHaveCount(0)
  await expect(pinBy(page, 'Ann')).toHaveCount(0)
  await card(page).getByRole('button', { name: 'Reopen' }).click()
  await expect(card(page).getByRole('button', { name: 'Resolve' })).toBeVisible()
  await expect(pinBy(page, 'Ann')).toBeVisible()
  expect((await getThread(page.request, project, thread.id)).body?.status).toBe('open')
})

test('only the creator can delete the thread, and it removes the pin', async ({
  browser,
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const thread = await seedThread(page.request, project, ann)
  const ben = await contextFor(browser, project, person('Ben'))
  try {
    await pinBy(ben.page, 'Ann').click()
    await expect(comments(ben.page)).toHaveCount(1)
    await card(ben.page).getByRole('button', { name: 'More' }).click()
    await expect(card(ben.page).getByRole('button', { name: 'Place on page' })).toBeVisible()
    await expect(card(ben.page).getByRole('button', { name: 'Delete thread' })).toHaveCount(0)
  } finally {
    await ben.context.close()
  }
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await card(page).getByRole('button', { name: 'More' }).click()
  await card(page).getByRole('button', { name: 'Delete thread' }).click()
  await card(page).getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(card(page)).toHaveCount(0)
  await expect(pinBy(page, 'Ann')).toHaveCount(0)
  expect((await getThread(page.request, project, thread.id)).status).toBe(404)
})

test('a reply draft survives closing, switching pins and comment mode', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann, { body: 'About the garden' })
  await seedThread(page.request, project, person('Ben'), {
    selector: '[data-testid="card-books"]',
    body: 'About the books',
  })
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await replyField(page).fill('Draft for Ann')
  await pinBy(page, 'Ann').click()
  await expect(card(page)).toHaveCount(0)
  await pinBy(page, 'Ann').click()
  await expect(replyField(page)).toHaveValue('Draft for Ann')
  await pinBy(page, 'Ben').click()
  await expect(comments(page).first()).toContainText('About the books')
  await expect(replyField(page)).toHaveValue('')
  await pinBy(page, 'Ann').click()
  await expect(replyField(page)).toHaveValue('Draft for Ann')
  await replyField(page).press('Escape')
  await expect(card(page)).toHaveCount(0)
  await pinBy(page, 'Ann').click()
  await expect(replyField(page)).toHaveValue('Draft for Ann')
  await commentButton(page).click()
  await expect(card(page)).toHaveCount(0)
  await commentButton(page).click()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
  await pinBy(page, 'Ann').click()
  await expect(replyField(page)).toHaveValue('Draft for Ann')
})

test('an edit draft survives Escape-and-restart and switching pins', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann, { body: 'Original' })
  await seedThread(page.request, project, person('Ben'), { selector: '[data-testid="card-books"]' })
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  const first = comments(page).first()
  const editor = card(page).getByRole('textbox', { name: 'Edit comment' })
  await first.hover()
  await first.getByRole('button', { name: 'Edit' }).click()
  await editor.fill('Thrown away')
  await editor.press('Escape')
  await expect(editor).toHaveCount(0)
  await expect(card(page)).toBeVisible()
  await first.hover()
  await first.getByRole('button', { name: 'Edit' }).click()
  await expect(editor).toHaveValue('Original')
  await editor.fill('Kept edit')
  await pinBy(page, 'Ben').click()
  await expect(editor).toHaveCount(0)
  await pinBy(page, 'Ann').click()
  await expect(editor).toHaveValue('Kept edit')
})

test('text typed while a reply is sending stays in the field', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/v1/threads/*/comments', async (route) => {
    await held
    await route.continue()
  })
  await pinBy(page, 'Ann').click()
  await replyField(page).fill('First thought')
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/comments') && r.request().method() === 'POST',
  )
  await sendButton(page).click()
  await replyField(page).fill('Second thought')
  release()
  expect((await response).status()).toBe(201)
  await expect(comments(page)).toHaveCount(2)
  await expect(comments(page).nth(1).locator('.comment-body')).toHaveText('First thought')
  await expect(replyField(page)).toHaveValue('Second thought')
})

test('Continue after the name prompt sends the current text', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ann'))
  await openAs(page, project, person(null))
  await pinBy(page, 'Ann').click()
  await replyField(page).fill('Old text')
  await sendButton(page).click()
  await expect(card(page).getByText('Add your name to continue.')).toBeVisible()
  await replyField(page).fill('New text')
  await nameField(page).fill('Ben')
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/comments') && r.request().method() === 'POST',
  )
  await card(page).getByRole('button', { name: 'Continue' }).click()
  expect((await response).request().postDataJSON()).toMatchObject({ body: 'New text' })
  await expect(comments(page).nth(1).locator('.comment-body')).toHaveText('New text')
  await expect(replyField(page)).toHaveValue('')
})

test('a first reaction with no saved name asks for the name, then reacts', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ann'))
  await openAs(page, project, person(null))
  await pinBy(page, 'Ann').click()
  await comments(page).first().hover()
  await card(page).getByRole('button', { name: 'Add reaction' }).click()
  await card(page).getByRole('button', { name: '🔥', exact: true }).click()
  await expect(nameField(page)).toBeFocused()
  await expect(card(page).getByRole('button', { name: /^🔥/ })).toHaveCount(0)
  await nameField(page).fill('Ben')
  const put = page.waitForResponse((r) => r.url().endsWith('/reactions'))
  await nameField(page).press('Enter')
  expect((await put).request().postDataJSON()).toMatchObject({ emoji: '🔥', authorName: 'Ben' })
  await expect(card(page).getByRole('button', { name: '🔥 1, you reacted' })).toBeVisible()
  await expect(nameField(page)).toHaveCount(0)
})

test('Escape in the reaction picker returns focus to Add reaction', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await comments(page).first().hover()
  const add = card(page).getByRole('button', { name: 'Add reaction' })
  await add.click()
  await expect(card(page).getByRole('toolbar', { name: 'Reactions' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(card(page).getByRole('toolbar', { name: 'Reactions' })).toHaveCount(0)
  await expect(card(page)).toBeVisible()
  expect(await focusedLabel(page)).toBe('Add reaction')
})

test('the reaction picker stays inside the comments area', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await comments(page).first().hover()
  await card(page).getByRole('button', { name: 'Add reaction' }).click()
  const picker = await boxOf(card(page).getByRole('toolbar', { name: 'Reactions' }))
  const area = await boxOf(card(page).locator('.thread-scroll'))
  const reply = await boxOf(replyField(page))
  expect(picker.y).toBeGreaterThanOrEqual(area.y - 1)
  expect(picker.y + picker.height).toBeLessThanOrEqual(area.y + area.height + 1)
  expect(picker.x + picker.width).toBeLessThanOrEqual(area.x + area.width + 1)
  const covers = (b: { x: number; y: number; width: number; height: number }) =>
    picker.x < b.x + b.width &&
    picker.x + picker.width > b.x &&
    picker.y < b.y + b.height &&
    picker.y + picker.height > b.y
  expect(covers(reply)).toBe(false)
})

test('Escape still closes the card after Back with the picker open', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann, { path: '/pins.html', selector: '#near-a' })
  await seedThread(page.request, project, person('Ben'), {
    path: '/pins.html',
    selector: '#near-b',
  })
  await openAs(page, project, ann, 'pins.html')
  await tack(page).getByRole('button', { name: '2 comments' }).click()
  await card(page).locator('.thread-row').first().click()
  await comments(page).first().hover()
  await card(page).getByRole('button', { name: 'Add reaction' }).click()
  await expect(card(page).getByRole('toolbar', { name: 'Reactions' })).toBeVisible()
  await card(page).getByRole('button', { name: 'Back' }).click()
  await expect(card(page).locator('.thread-row')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
})

test('deleting the only comment deletes the thread; one of two keeps it', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const solo = await seedThread(page.request, project, ann, { body: 'Alone' })
  const pair = await seedThread(page.request, project, ann, {
    selector: '[data-testid="card-books"]',
    body: 'First of two',
  })
  await seedReply(page.request, project, ann, pair.id, 'Second of two')
  await openAs(page, project, ann)
  const pins = tack(page).locator('.pin')
  await expect(pins).toHaveCount(2)

  await pins.nth(1).click()
  await expect(comments(page)).toHaveCount(2)
  await comments(page).nth(1).hover()
  await comments(page).nth(1).getByRole('button', { name: 'Delete' }).click()
  await expect(card(page).getByText('Delete this comment?')).toBeVisible()
  await card(page).getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(comments(page)).toHaveCount(1)
  await expect(card(page)).toBeVisible()
  await page.keyboard.press('Escape')

  await pins.nth(0).click()
  await expect(comments(page).first()).toContainText('Alone')
  await comments(page).first().hover()
  await comments(page).first().getByRole('button', { name: 'Delete' }).click()
  await expect(card(page).getByText('Delete this thread?')).toBeVisible()
  await card(page).getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(card(page)).toHaveCount(0)
  await expect(pins).toHaveCount(1)
  await expect.poll(() => focusedLabel(page)).toBe('Comment')
  await page.reload()
  await expect(commentButton(page)).toBeVisible()
  await expect(pins).toHaveCount(1)
  expect((await getThread(page.request, project, solo.id)).status).toBe(404)
  expect((await getThread(page.request, project, pair.id)).status).toBe(200)
})

test('resolving closes the card and focuses the Comment button', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await card(page).getByRole('button', { name: 'Resolve' }).click()
  await expect(card(page)).toHaveCount(0)
  await expect(pinBy(page, 'Ann')).toHaveCount(0)
  await expect.poll(() => focusedLabel(page)).toBe('Comment')
})

test('the comment actions show for keyboard focus and are always shown on touch', async ({
  browser,
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await settled(page)
  const tools = comments(page).first().locator('.comment-tools')
  await page.mouse.move(1, 1)
  await expect(tools).toHaveCSS('opacity', '0')
  for (let i = 0; i < 10 && (await focusedLabel(page)) !== 'Edit'; i++) {
    await page.keyboard.press('Tab')
  }
  expect(await focusedLabel(page)).toBe('Edit')
  await expect(tools).toHaveCSS('opacity', '1')
  await expect(card(page).getByRole('tooltip')).toHaveText('Edit')
  await page.keyboard.press('Enter')
  await expect(card(page).getByRole('textbox', { name: 'Edit comment' })).toBeFocused()

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  try {
    const phone = await context.newPage()
    await openAs(phone, project, ann)
    await pinBy(phone, 'Ann').tap()
    await expect(comments(phone)).toHaveCount(1)
    const touchTools = comments(phone).first().locator('.comment-tools')
    await expect(touchTools).toHaveCSS('opacity', '1')
    await touchTools.getByRole('button', { name: 'Delete' }).tap()
    await expect(card(phone).getByText('Delete this thread?')).toBeVisible()
  } finally {
    await context.close()
  }
})

test('Enter on Add reaction moves focus into the emoji row, and Escape brings it back', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await settled(page)
  for (let i = 0; i < 10 && (await focusedLabel(page)) !== 'Add reaction'; i++) {
    await page.keyboard.press('Tab')
  }
  expect(await focusedLabel(page)).toBe('Add reaction')
  await page.keyboard.press('Enter')
  await expect(card(page).getByRole('toolbar', { name: 'Reactions' })).toBeVisible()
  expect(await focusedLabel(page)).toBe('👍')
  await page.keyboard.press('Tab')
  expect(await focusedLabel(page)).toBe('❤️')
  await page.keyboard.press('ArrowRight')
  expect(await focusedLabel(page)).toBe('😂')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  expect(await focusedLabel(page)).toBe('🔥')
  await page.keyboard.press('Escape')
  await expect(card(page).getByRole('toolbar', { name: 'Reactions' })).toHaveCount(0)
  expect(await focusedLabel(page)).toBe('Add reaction')
  await expect(card(page)).toBeVisible()
})

for (const scheme of ['light', 'dark'] as const) {
  test(`the comment actions clear the text and the name, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    const project = await newProject(page.request)
    const long = person('Maximiliana Alessandra Ottaviani-Rosenkrantz de la Fontaines')
    expect(long.name?.length).toBe(60)
    await seedThread(page.request, project, long, {
      body: 'Long name, long text that fills the row',
    })
    await openAs(page, project, long)
    await tack(page).locator('.pin').first().click()
    await settled(page)
    const row = comments(page).first()
    await row.hover()
    const tools = row.locator('.comment-tools')
    await expect(tools).toHaveCSS('opacity', '1')
    const [t, body, name, time] = await Promise.all([
      boxOf(tools),
      boxOf(row.locator('.comment-body')),
      boxOf(row.locator('.name')),
      boxOf(row.locator('.comment-head .meta').first()),
    ])
    const shadowReach = 3
    expect(t.y + t.height + shadowReach).toBeLessThanOrEqual(body.y)
    expect(name.x + name.width).toBeLessThanOrEqual(t.x)
    expect(time.x + time.width).toBeLessThanOrEqual(t.x)
    expect(await row.locator('.name').evaluate((el) => getComputedStyle(el).textOverflow)).toBe(
      'ellipsis',
    )
    await row.getByRole('button', { name: 'Edit' }).click()
    const field = await boxOf(card(page).getByRole('textbox', { name: 'Edit comment' }))
    await row.hover()
    const after = await boxOf(tools)
    expect(after.y + after.height + shadowReach).toBeLessThanOrEqual(field.y)
  })
}

test('the card header shows the tag and one truncated line of element text', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const text = 'Garden kit '.repeat(19).slice(0, 200)
  await apiClient(page.request, project, ann.device).post('/threads', {
    pageUrl: `${FIXTURES}/basic.html`,
    anchor: {
      selector: '[data-testid="card-garden"]',
      text: '',
      index: 0,
      offsetX: 10,
      offsetY: 30,
    },
    element: { text, values: {}, markup: '' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'e2e',
    body: 'About the title',
    authorName: 'Ann',
  })
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await settled(page)
  const title = card(page).locator('.head-title')
  await expect(title.locator('.tag')).toHaveText('li')
  const quote = title.locator('.quote')
  await expect(quote).toHaveCSS('text-overflow', 'ellipsis')
  await expect(quote).toHaveCSS('white-space', 'nowrap')
  await expect(quote).toHaveCSS('font-weight', '500')
  expect(await quote.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  const line = Number.parseFloat(await quote.evaluate((el) => getComputedStyle(el).lineHeight))
  expect((await boxOf(title)).height).toBeLessThanOrEqual(line + 1)
})

test('a tooltip shows for keyboard focus but not for focus moved by script after a click', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await settled(page)
  await page.mouse.move(1, 1)
  await card(page)
    .getByRole('button', { name: 'Resolve' })
    .evaluate((el) => (el as HTMLElement).focus())
  await page.waitForTimeout(600)
  await expect(card(page).getByRole('tooltip')).toHaveCount(0)
  await page.keyboard.press('Tab')
  expect(await focusedLabel(page)).toBe('More')
  await expect(card(page).getByRole('tooltip')).toHaveText('More')
})

const focusedName = (page: Page) =>
  page.evaluate(() => {
    const active = document.querySelector('tack-root')?.shadowRoot?.activeElement
    return active ? (active.getAttribute('aria-label') ?? active.textContent?.trim() ?? '') : null
  })

const focusInCard = (page: Page) =>
  page.evaluate(() => {
    const active = document.querySelector('tack-root')?.shadowRoot?.activeElement
    return !!active?.closest('[role="dialog"][aria-label="Comment thread"]')
  })

async function tabTo(page: Page, name: string, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  for (let i = 0; i < 25 && (await focusedName(page)) !== name; i++) {
    await page.keyboard.press(key)
  }
  expect(await focusedName(page)).toBe(name)
}

test('picking an emoji with the keyboard lands on its chip, and removing it lands on Add reaction', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await settled(page)
  await tabTo(page, 'Add reaction')
  await page.keyboard.press('Enter')
  expect(await focusedName(page)).toBe('👍')
  const added = page.waitForResponse((r) => r.url().endsWith('/reactions'))
  await page.keyboard.press('Enter')
  await expect(card(page).getByRole('button', { name: '👍 1, you reacted' })).toBeVisible()
  expect(await focusedName(page)).toBe('👍 1, you reacted')
  expect((await added).status()).toBe(200)
  await page.keyboard.press('Enter')
  await expect(card(page).getByRole('button', { name: /^👍/ })).toHaveCount(0)
  expect(await focusedName(page)).toBe('Add reaction')

  await page.keyboard.press('Enter')
  const party = page.waitForResponse((r) => r.url().endsWith('/reactions'))
  await card(page).getByRole('button', { name: '🎉', exact: true }).click()
  await expect(card(page).getByRole('button', { name: '🎉 1, you reacted' })).toBeVisible()
  expect(await focusInCard(page)).toBe(true)
  expect((await party).status()).toBe(200)
  await card(page).getByRole('button', { name: 'Add reaction' }).focus()

  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  expect(await focusedName(page)).toBe('👍 1, you reacted')
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
})

test('edit, delete, the More list and Send keep keyboard focus inside the card', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const thread = await seedThread(page.request, project, ann, { body: 'First' })
  await seedReply(page.request, project, ann, thread.id, 'Second')
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await settled(page)
  await expect(comments(page)).toHaveCount(2)

  await tabTo(page, 'Edit')
  await page.keyboard.press('Enter')
  expect(await focusedName(page)).toBe('Edit comment')
  await page.keyboard.press('Tab')
  expect(await focusedName(page)).toBe('Cancel')
  await page.keyboard.press('Enter')
  expect(await focusedName(page)).toBe('Edit')
  expect(await focusInCard(page)).toBe(true)

  await page.keyboard.press('Enter')
  await page.keyboard.type(' edited')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(comments(page).first().locator('.comment-body')).toHaveText('First edited')
  await expect.poll(() => focusedName(page)).toBe('Edit')

  await page.keyboard.press('Tab')
  expect(await focusedName(page)).toBe('Delete')
  await page.keyboard.press('Enter')
  expect(await focusedName(page)).toBe('Cancel')
  await page.keyboard.press('Enter')
  expect(await focusedName(page)).toBe('Delete')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  expect(await focusedName(page)).toBe('Delete')
  await page.keyboard.press('Enter')
  await expect(comments(page)).toHaveCount(1)
  await expect.poll(() => focusedName(page)).toBe('Reply')

  await tabTo(page, 'More', 'Shift+Tab')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  expect(await focusedName(page)).toBe('Place on page')
  await page.keyboard.press('Tab')
  expect(await focusedName(page)).toBe('Copy link')
  await page.keyboard.press('Tab')
  expect(await focusedName(page)).toBe('Delete thread')
  await page.keyboard.press('Escape')
  expect(await focusedName(page)).toBe('More')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  expect(await focusedName(page)).toBe('Cancel')
  await page.keyboard.press('Enter')
  expect(await focusedName(page)).toBe('More')

  await tabTo(page, 'Reply')
  await page.keyboard.type('Third')
  await page.keyboard.press('Tab')
  expect(await focusedName(page)).toBe('Send')
  await page.keyboard.press('Enter')
  await expect(comments(page)).toHaveCount(2)
  await expect.poll(() => focusedName(page)).toBe('Reply')
})

test('Continue after the name prompt and Back in a cluster keep focus inside the card', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ann'), {
    path: '/pins.html',
    selector: '#near-a',
  })
  await seedThread(page.request, project, person('Cat'), {
    path: '/pins.html',
    selector: '#near-b',
  })
  await openAs(page, project, person(null), 'pins.html')
  await tack(page).getByRole('button', { name: '2 comments' }).click()
  await card(page).locator('.thread-row').first().click()
  await expect(comments(page)).toHaveCount(1)
  await tabTo(page, 'Reply')
  await page.keyboard.type('Hello')
  await page.keyboard.press('Enter')
  await expect(nameField(page)).toBeFocused()
  await page.keyboard.type('Ben')
  await page.keyboard.press('Tab')
  expect(await focusedName(page)).toBe('Continue')
  await page.keyboard.press('Enter')
  await expect(comments(page)).toHaveCount(2)
  expect(await focusInCard(page)).toBe(true)
  await expect.poll(() => focusedName(page)).toBe('Reply')

  await tabTo(page, 'Back', 'Shift+Tab')
  await page.keyboard.press('Enter')
  await expect(card(page).locator('.thread-row')).toHaveCount(2)
  expect(await focusInCard(page)).toBe(true)
})

test('clicking the empty part of the reply box focuses the field, clicking Send does not', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await settled(page)
  const box = await boxOf(card(page).locator('.reply-box'))
  await page.mouse.click(box.x + box.width - 60, box.y + box.height - 12)
  await expect(replyField(page)).toBeFocused()
  await replyField(page).fill('From the mouse')
  await page.evaluate(() => {
    const root = document.querySelector('tack-root')?.shadowRoot
    const seen: string[] = []
    ;(window as unknown as { __focused: string[] }).__focused = seen
    root?.addEventListener('focusin', (event) =>
      seen.push((event.target as Element).getAttribute('aria-label') ?? ''),
    )
  })
  await page.mouse.move(1, 1)
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/comments') && r.request().method() === 'POST',
  )
  await sendButton(page).click()
  expect((await response).status()).toBe(201)
  await expect(comments(page)).toHaveCount(2)
  const order = await page.evaluate(() => (window as unknown as { __focused: string[] }).__focused)
  expect(order[0]).toBe('Send')
  expect(order.indexOf('Reply')).not.toBe(0)
})

test('typing in the page while a reply is sending keeps focus in the page', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/v1/threads/*/comments', async (route) => {
    await held
    await route.continue()
  })
  await pinBy(page, 'Ann').click()
  await replyField(page).fill('Sent while typing')
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/comments') && r.request().method() === 'POST',
  )
  await sendButton(page).click()
  await page.locator('#name-input').focus()
  await page.keyboard.type('hello')
  release()
  expect((await response).status()).toBe(201)
  await expect(comments(page)).toHaveCount(2)
  await page.keyboard.type(' world')
  await expect(page.locator('#name-input')).toHaveValue('hello world')
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('name-input')
})

test('a failed send never pulls focus back from the page later', async ({ page }) => {
  await page.clock.install()
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await page.route('**/v1/threads/*/comments', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue(),
  )
  await pinBy(page, 'Ann').click()
  await replyField(page).fill('Will fail')
  await sendButton(page).click()
  await expect(errorLine(page)).toHaveText("Couldn't save. Try again.")
  await page.locator('#name-input').click()
  await page.keyboard.type('x')
  await page.clock.runFor(61_000)
  await page.keyboard.type('y')
  await expect(page.locator('#name-input')).toHaveValue('xy')
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('name-input')
})

test('clicking the page closes the thread, and the click still works', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await openAs(page, project, ann)
  await pinBy(page, 'Ann').click()
  await replyField(page).fill('Half typed')
  await page.locator('#counter-button').click()
  await expect(card(page)).toHaveCount(0)
  await expect(page.locator('#counter')).toHaveText('1')
  await expect(page.locator('#counter-button')).toBeFocused()
  await pinBy(page, 'Ann').click()
  await expect(replyField(page)).toHaveValue('Half typed')

  await comments(page).first().hover()
  await comments(page).first().getByRole('button', { name: 'Edit' }).click()
  await card(page).getByRole('textbox', { name: 'Edit comment' }).fill('Better words')
  await page.locator('h1').click()
  await expect(card(page)).toHaveCount(0)
  await pinBy(page, 'Ann').click()
  await expect(card(page).getByRole('textbox', { name: 'Edit comment' })).toHaveValue(
    'Better words',
  )
})

test('a page that keeps its clicks to itself still closes the thread', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ann'))
  await page.addInitScript(() => {
    document.addEventListener(
      'click',
      (e) => {
        if ((e.target as Element).localName !== 'tack-root') e.stopImmediatePropagation()
      },
      true,
    )
  })
  await openAs(page, project, person('Ben'))
  await pinBy(page, 'Ann').click()
  await expect(card(page)).toBeVisible()
  await page.locator('h1').click()
  await expect(card(page)).toHaveCount(0)
})

test('selecting text, scrolling, keys and clicks made by the page keep the thread open', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ann'))
  await openAs(page, project, person('Ben'))
  await pinBy(page, 'Ann').click()
  const title = await boxOf(page.locator('h1'))
  await page.mouse.move(title.x + 4, title.y + title.height / 2)
  await page.mouse.down()
  await page.mouse.move(title.x + 120, title.y + title.height / 2)
  await page.mouse.up()
  await page.mouse.wheel(0, 40)
  await page.evaluate(() => document.getElementById('counter-button')?.click())
  await page.locator('#counter-button').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#counter')).toHaveText('2')
  await expect(card(page)).toBeVisible()
})

test('clicking another pin switches threads, and the page closes a cluster list', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ann'), { body: 'From Ann' })
  await seedThread(page.request, project, person('Ben'), {
    selector: '[data-testid="card-books"]',
    body: 'From Ben',
  })
  await seedThread(page.request, project, person('Cat'), {
    selector: '[data-testid="card-books"]',
    body: 'From Cat',
  })
  await openAs(page, project, person('Dee'))
  await pinBy(page, 'Ann').click()
  await expect(comments(page)).toContainText('From Ann')
  await tack(page)
    .getByRole('button', { name: /^2 comments/ })
    .click()
  await expect(card(page)).toContainText('From Cat')
  await page.locator('h1').click()
  await expect(card(page)).toHaveCount(0)
})

test('the arrows step through open comments down the page and wrap', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Low'), { selector: '#long', offsetY: 90 })
  await seedThread(page.request, project, person('Top'), {
    selector: 'body > main:nth-of-type(1) > h1:nth-of-type(1)',
  })
  await openAs(page, project, person('Dee'))
  await pinBy(page, 'Top').click()
  await expect(comments(page)).toContainText('Top')
  await card(page).getByRole('button', { name: 'Next comment' }).click()
  await expect(comments(page)).toContainText('Low')
  await expect(pinBy(page, 'Low')).toBeInViewport()
  await card(page).getByRole('button', { name: 'Next comment' }).click()
  await expect(comments(page)).toContainText('Top')
  await card(page).getByRole('button', { name: 'Previous comment' }).click()
  await expect(comments(page)).toContainText('Low')
})

test('there are no arrows with a single comment', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ann'))
  await openAs(page, project, person('Ben'))
  await pinBy(page, 'Ann').click()
  await expect(comments(page)).toHaveCount(1)
  await expect(card(page).getByRole('button', { name: 'Next comment' })).toHaveCount(0)
})

test('Shift+C and the toolbar hide pins; the dot stays, and pins return when needed', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ann'))
  await openAs(page, project, person('Ben'))
  const pins = tack(page).locator('.pin')
  await expect(pins).toHaveCount(1)
  await page.keyboard.press('Shift+C')
  await expect(pins).toHaveCount(0)
  await expect(tack(page).locator('.bar .dot')).toBeVisible()
  await tack(page).getByRole('button', { name: 'Show pins' }).click()
  await expect(pins).toHaveCount(1)

  await pinBy(page, 'Ann').click()
  await expect(card(page)).toBeVisible()
  await tack(page).getByRole('button', { name: 'Hide pins' }).click()
  await expect(card(page)).toHaveCount(0)
  await expect(pins).toHaveCount(0)
  await page.keyboard.press('c')
  await expect(pins).toHaveCount(1)
  await page.keyboard.press('Escape')

  await page.keyboard.press('Shift+C')
  await expect(pins).toHaveCount(0)
  await tack(page)
    .getByRole('button', { name: /^Comments/ })
    .click()
  await tack(page).getByRole('button', { name: /^Ann,/ }).click()
  await expect(pins).toHaveCount(1)
  await expect(card(page)).toBeVisible()
  await page.keyboard.press('Shift+C')
  await page.reload()
  await expect(pins).toHaveCount(1)
})

test('the toolbar fits a 320 px window', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 })
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ann'))
  await openAs(page, project, person('Ben'))
  const bar = tack(page).getByRole('toolbar', { name: 'Tack' })
  const fits = async () => {
    const box = await boxOf(bar)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    expect(await bar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  }
  await fits()
  await page.keyboard.press('c')
  await fits()
})
