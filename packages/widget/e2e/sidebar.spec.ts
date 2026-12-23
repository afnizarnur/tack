import { randomUUID } from 'node:crypto'
import {
  type APIRequestContext,
  type Browser,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test'
import {
  apiClient,
  commentButton,
  FIXTURES,
  fixtureUrl,
  newProject,
  type Project,
  tack,
} from './helpers'

type Person = { device: ReturnType<typeof randomUUID>; name: string }

const person = (name: string): Person => ({ device: randomUUID(), name })

const list = (page: Page) => tack(page).getByRole('dialog', { name: 'Comments' })
const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const commentsButton = (page: Page) =>
  tack(page).getByRole('button', { name: /^Comments(, \d+ open)?(, \d+ unread)?$/ })
const search = (page: Page) => list(page).getByRole('textbox', { name: 'Search comments' })
const status = (page: Page, name: 'Open' | 'Resolved') =>
  list(page).getByRole('radiogroup', { name: 'Status' }).getByRole('radio', { name })
const onlyMine = (page: Page) => list(page).getByRole('switch', { name: 'Only mine' })
const rows = (page: Page) => list(page).locator('.list-row')
const rowBy = (page: Page, name: string) =>
  list(page).getByRole('button', { name: new RegExp(`^${name},`) })
const pins = (page: Page) => tack(page).locator('.pin')
const pinBy = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: `Comment by ${name}` })

const COFFEE = '[data-testid="card-coffee"]'
const GARDEN = '[data-testid="card-garden"]'
const BOOKS = '[data-testid="card-books"]'
const HIDDEN = '#signup > p:nth-of-type(1)'

type Box = { x: number; y: number; width: number; height: number }

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('element has no box')
  return box
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

async function settled(locator: Locator) {
  await locator.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
}

async function openAs(
  page: Page,
  project: Project,
  who: Person | null,
  fixture = 'basic.html',
  extra = '',
) {
  if (who) {
    await page.addInitScript(
      ({ device, name }) => {
        localStorage.setItem('tack:device', device)
        localStorage.setItem('tack:name', name)
      },
      { device: who.device, name: who.name },
    )
  }
  await page.goto(fixtureUrl(fixture, project) + extra)
  await expect(commentButton(page)).toBeVisible()
}

async function contextFor(browser: Browser, project: Project, who: Person) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await openAs(page, project, who)
  return { context, page }
}

async function seedThread(
  request: APIRequestContext,
  project: Project,
  who: Person,
  options: { selector?: string; text?: string; body?: string; pageUrl?: string } = {},
) {
  const res = await apiClient(request, project, who.device).post('/threads', {
    pageUrl: options.pageUrl ?? `${FIXTURES}/basic.html`,
    anchor: { selector: options.selector ?? GARDEN, text: '', index: 0, offsetX: 20, offsetY: 50 },
    element: { text: options.text ?? '', values: {}, markup: '' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'e2e',
    body: options.body ?? 'Too tight',
    authorName: who.name,
  })
  expect(res.status()).toBe(201)
  return (await res.json()) as { id: string; pageUrl: string }
}

async function postComment(page: Page, selector: string, body: string) {
  await commentButton(page).click()
  const box = await boxOf(page.locator(selector))
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await tack(page).getByRole('textbox', { name: 'Comment', exact: true }).fill(body)
  const response = page.waitForResponse(
    (r) => r.url() === 'http://localhost:8787/v1/threads' && r.request().method() === 'POST',
  )
  await tack(page).getByRole('button', { name: 'Post' }).click()
  expect((await response).status()).toBe(201)
  await expect(card(page)).toBeVisible()
}

async function openList(page: Page) {
  await commentsButton(page).click()
  await expect(list(page)).toBeVisible()
}

test('the pill counts open threads as they are posted and resolved', async ({ page }) => {
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  const button = commentsButton(page)
  await expect(button).toHaveAccessibleName('Comments')
  await expect(button.locator('.count')).toHaveCount(0)
  await expect(button).toHaveAttribute('aria-expanded', 'false')

  await postComment(page, COFFEE, 'First')
  await expect(button).toHaveAccessibleName('Comments, 1 open')
  await expect(button.locator('.count')).toHaveText('1')

  await page.keyboard.press('Escape')
  await postComment(page, GARDEN, 'Second')
  await expect(button).toHaveAccessibleName('Comments, 2 open')
  await expect(button.locator('.count')).toHaveText('2')

  await card(page).getByRole('button', { name: 'Resolve' }).click()
  await expect(card(page)).toHaveCount(0)
  await expect(button).toHaveAccessibleName('Comments, 1 open')
  await expect(button.locator('.count')).toHaveText('1')

  await button.click()
  await expect(button).toHaveAttribute('aria-expanded', 'true')
})

test('search and Only mine narrow the list, and Only mine works right after a first comment', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ben = person('Ben')
  await seedThread(page.request, project, ben, {
    selector: GARDEN,
    text: 'Garden kit',
    body: 'Seeds and soil for a balcony',
  })
  await openAs(page, project, person('Ann'))

  await openList(page)
  await expect(rows(page)).toHaveCount(1)
  await onlyMine(page).click()
  await expect(onlyMine(page)).toHaveAttribute('aria-checked', 'true')
  await expect(rows(page)).toHaveCount(0)
  await expect(list(page)).toContainText('Nothing matches')
  await commentsButton(page).click()
  await expect(list(page)).toHaveCount(0)

  await postComment(page, COFFEE, 'Mine')
  await page.keyboard.press('Escape')
  await openList(page)
  await expect(onlyMine(page)).toHaveAttribute('aria-checked', 'false')
  await expect(rows(page)).toHaveCount(2)
  await onlyMine(page).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rowBy(page, 'Ann')).toBeVisible()
  await expect(rowBy(page, 'Ben')).toHaveCount(0)
  await onlyMine(page).click()

  await search(page).fill('  BEN ')
  await expect(rows(page)).toHaveCount(1)
  await expect(rowBy(page, 'Ben')).toBeVisible()
  await search(page).fill('mine')
  await expect(rows(page)).toHaveCount(1)
  await expect(rowBy(page, 'Ann')).toContainText('Mine')
  await search(page).fill('balcony')
  await expect(rows(page)).toHaveCount(1)
  await expect(rowBy(page, 'Ben')).toBeVisible()
  await search(page).fill('nothing like this')
  await expect(rows(page)).toHaveCount(0)
  await expect(list(page)).toContainText('Nothing matches')
})

test('the list keeps its search while open and resets it when reopened; comment mode closes it', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'))
  await openAs(page, project, person('Ann'))
  await openList(page)
  await search(page).fill('ben')
  await status(page, 'Resolved').click()
  await expect(list(page)).toContainText('Nothing matches')
  await status(page, 'Open').click()
  await expect(search(page)).toHaveValue('ben')
  await commentsButton(page).click()
  await openList(page)
  await expect(search(page)).toHaveValue('')
  await expect(status(page, 'Open')).toBeChecked()
  await commentButton(page).click()
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(list(page)).toHaveCount(0)
})

test('typing in the search field never triggers the C shortcut', async ({ page }) => {
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'))
  await openList(page)
  await search(page).click()
  await page.keyboard.type('cc C')
  await expect(search(page)).toHaveValue('cc C')
  await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(list(page)).toBeVisible()
  await expect(list(page)).toContainText('Nothing matches')
})

test('clicking a row scrolls its element into view and opens a card beside the list', async ({
  page,
  browserName,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), {
    selector: '#counter-button',
    text: 'Add one',
  })
  await openAs(page, project, person('Ann'))
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const element = page.locator('#counter-button')
  await expect.poll(async () => (await boxOf(element)).y + 100).toBeLessThan(0)

  await openList(page)
  await rowBy(page, 'Ben').click()
  await expect(card(page)).toBeVisible()
  await expect(list(page)).toBeVisible()
  await expect
    .poll(async () => {
      const box = await boxOf(element)
      return Math.abs(box.y + box.height / 2 - 400)
    })
    .toBeLessThan(browserName === 'firefox' ? 60 : 40)
  await settled(card(page))
  await expect
    .poll(async () => {
      const [c, l, e] = await Promise.all([boxOf(card(page)), boxOf(list(page)), boxOf(element)])
      return { list: overlaps(c, l), element: overlaps(c, e) }
    })
    .toEqual({ list: false, element: false })
  await expect(card(page).locator('article.comment')).toHaveCount(1)
})

test('a hidden element’s row opens the thread docked in the list with a note', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), {
    selector: HIDDEN,
    text: 'Sheet hidden note',
    body: 'Where did this go?',
    pageUrl: `${FIXTURES}/pins.html`,
  })
  await openAs(page, project, person('Ann'), 'pins.html')
  await expect(pins(page)).toHaveCount(0)
  await openList(page)
  await expect(list(page).getByRole('heading')).toHaveCount(0)
  await rowBy(page, 'Ben').click()
  await expect(list(page)).toContainText('This element is hidden right now.')
  await expect(list(page).locator('article.comment')).toHaveText(/Where did this go\?/)
  await expect(card(page)).toHaveCount(0)
  await list(page).getByRole('button', { name: 'Back' }).click()
  await expect(rowBy(page, 'Ben')).toBeVisible()
  await expect(rowBy(page, 'Ben')).toBeFocused()
})

test('a removed element is listed under Not on screen, and can be replied to and resolved there', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann, {
    selector: BOOKS,
    text: 'Book swap',
    body: 'The swap needs a date',
  })
  await openAs(page, project, ann)
  await page.goto(`${fixtureUrl('basic.html', project)}&tack-remove=card-books`)
  await expect(commentButton(page)).toBeVisible()
  await expect(page.locator(BOOKS)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(0)

  await openList(page)
  await expect(list(page).getByRole('heading', { name: 'Not on screen' })).toBeVisible()
  const row = rowBy(page, 'Ann')
  await expect(row).toContainText('The swap needs a date')
  await expect(row).not.toContainText('Book swap')
  await row.click()
  await expect(card(page)).toHaveCount(0)
  await expect(list(page).locator('article.comment')).toHaveCount(1)

  await list(page).getByRole('textbox', { name: 'Reply' }).fill('Next Friday works')
  await list(page).getByRole('button', { name: 'Send' }).click()
  await expect(list(page).locator('article.comment')).toHaveCount(2)
  await expect(list(page).locator('article.comment').last()).toContainText('Next Friday works')

  await list(page).getByRole('button', { name: 'Resolve' }).click()
  await expect(list(page).getByRole('textbox', { name: 'Search comments' })).toBeVisible()
  await expect(rows(page)).toHaveCount(0)
  await expect(list(page)).toContainText('No comments yet')
  await status(page, 'Resolved').click()
  await expect(list(page).getByRole('heading', { name: 'Not on screen' })).toBeVisible()
  await expect(rowBy(page, 'Ann')).toContainText('2')
})

test('a thread from another page links to its exact url and draws no pin here', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const url = `${FIXTURES}/other.html?option=b`
  const saved = await seedThread(page.request, project, person('Ben'), {
    selector: '[data-testid="plan"]',
    text: 'Starter plan, five dollars a month.',
    pageUrl: url,
  })
  expect(saved.pageUrl).toBe(url)
  await openAs(page, project, person('Ann'))
  await expect(pins(page)).toHaveCount(0)
  await openList(page)
  await expect(list(page).getByRole('heading', { name: 'Other pages' })).toBeVisible()
  const link = list(page).getByRole('link', { name: /^Ben,/ })
  await expect(link).toHaveAttribute('href', `${url}&tack=${saved.id}`)
  await expect(link).not.toHaveAttribute('target', /.*/)
  await expect(link).toContainText('/other.html')
  await expect(link).toContainText('Too tight')
  await link.click()
  await expect(page).toHaveURL(`${url}&tack=${saved.id}`)
})

test('Resolved shows faded pins that open with Reopen, and reopening moves the thread back', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ben = person('Ben')
  await seedThread(page.request, project, ben, { selector: COFFEE })
  const done = await seedThread(page.request, project, ben, {
    selector: GARDEN,
    text: 'Garden kit',
    body: 'Garden first',
  })
  const res = await apiClient(page.request, project, ben.device).post(
    `/threads/${done.id}/resolve`,
    {},
  )
  expect(res.status()).toBe(200)
  await openAs(page, project, person('Ann'))
  await expect(pins(page)).toHaveCount(1)

  await openList(page)
  await expect(status(page, 'Open')).toBeChecked()
  await expect(rows(page)).toHaveCount(1)
  await status(page, 'Resolved').click()
  await expect(status(page, 'Resolved')).toBeChecked()
  await expect(rows(page)).toHaveCount(1)
  await expect(rowBy(page, 'Ben')).toContainText('Garden first')
  await expect(pins(page)).toHaveCount(2)
  const faded = tack(page).locator('.pin.resolved')
  await expect(faded).toHaveCount(1)
  await expect(faded.locator('.bubble')).toHaveCSS('opacity', '0.4')
  await expect(faded.locator('.badge')).toBeVisible()

  await status(page, 'Open').click()
  await expect(pins(page)).toHaveCount(1)
  await status(page, 'Resolved').click()
  await expect(faded).toHaveCount(1)
  await commentsButton(page).click()
  await expect(pins(page)).toHaveCount(1)

  await openList(page)
  await status(page, 'Resolved').click()
  await faded.click()
  await expect(card(page).locator('.resolved-line')).toHaveText('Resolved by Ben, now')
  await card(page).getByRole('button', { name: 'Reopen' }).click()
  await expect(card(page).getByRole('button', { name: 'Resolve' })).toBeVisible()
  await expect(list(page)).toContainText('No resolved comments')
  await status(page, 'Open').click()
  await expect(rows(page)).toHaveCount(2)
  await expect(tack(page).locator('.pin.resolved')).toHaveCount(0)
  await expect(pinBy(page, 'Ben')).toHaveCount(2)
})

test('an unread dot shows after someone replies and clears when the thread is opened', async ({
  browser,
  request,
}) => {
  const project = await newProject(request)
  const ann = person('Ann')
  const ben = person('Ben')
  const a = await contextFor(browser, project, ann)
  await postComment(a.page, COFFEE, 'Ann asks')
  await a.page.keyboard.press('Escape')
  await openList(a.page)
  await expect(rowBy(a.page, 'Ann').locator('.dot')).toHaveCount(0)

  const b = await contextFor(browser, project, ben)
  await pinBy(b.page, 'Ann').click()
  await card(b.page).getByRole('textbox', { name: 'Reply' }).fill('Ben answers')
  await card(b.page).getByRole('button', { name: 'Send' }).click()
  await expect(card(b.page).locator('article.comment')).toHaveCount(2)

  await a.page.reload()
  await openList(a.page)
  const row = rowBy(a.page, 'Ann')
  await expect(row.locator('.dot')).toHaveCount(1)
  await expect(row).toHaveAccessibleName(/, unread$/)
  await row.click()
  await expect(card(a.page).locator('article.comment')).toHaveCount(2)
  await expect(row.locator('.dot')).toHaveCount(0)
  await expect(row).not.toHaveAccessibleName(/unread/)
  await a.context.close()
  await b.context.close()
})

test('a reply marks the pin, the toolbar and the row, and opening clears all three', async ({
  page,
}) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  const mine = await seedThread(page.request, project, ann, { selector: COFFEE })
  await openAs(page, project, ann)
  await expect(tack(page).locator('.dot')).toHaveCount(0)
  await expect(tack(page).locator('.pin.unread')).toHaveCount(0)
  await expect(tack(page).getByRole('button', { name: 'Comments, 1 open' })).toBeVisible()

  const reply = await apiClient(page.request, project).post(`/threads/${mine.id}/comments`, {
    body: 'Agreed',
    authorName: 'Ben',
  })
  expect(reply.status()).toBe(201)
  await page.reload()
  const pin = tack(page).getByRole('button', { name: 'Comment by Ann, unread', exact: true })
  await expect(pin).toHaveClass(/unread/)
  await expect(pin.locator('.dot')).toHaveCount(0)
  await expect(
    tack(page).getByRole('button', { name: 'Comments, 1 open, 1 unread' }).locator('.dot'),
  ).toBeVisible()
  await openList(page)
  await expect(rowBy(page, 'Ann').locator('.dot')).toBeVisible()

  await pin.click()
  await expect(card(page).locator('article.comment')).toHaveCount(2)
  await expect(tack(page).locator('.dot')).toHaveCount(0)
  await expect(tack(page).locator('.pin.unread')).toHaveCount(0)
  await page.reload()
  await expect(pins(page)).toHaveCount(1)
  await expect(tack(page).locator('.dot')).toHaveCount(0)
  await expect(tack(page).locator('.pin.unread')).toHaveCount(0)
})

test('Escape closes the thread card first and the list second', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), { selector: COFFEE })
  await openAs(page, project, person('Ann'))
  await openList(page)
  await rowBy(page, 'Ben').click()
  await expect(card(page)).toBeVisible()
  await expect(card(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  await expect(list(page)).toBeVisible()
  await expect(rowBy(page, 'Ben')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)
  await expect(commentsButton(page)).toBeFocused()
  await expect(commentsButton(page)).toHaveAttribute('aria-expanded', 'false')
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the list is a bottom sheet that closes when a thread opens', async ({ page }) => {
    const project = await newProject(page.request)
    await seedThread(page.request, project, person('Ben'), { selector: COFFEE })
    await openAs(page, project, person('Ann'))
    await openList(page)
    await settled(list(page))
    const box = await boxOf(list(page))
    expect(box.x).toBe(0)
    expect(box.width).toBe(390)
    expect(Math.round(box.y + box.height)).toBe(844)
    expect(box.height).toBeLessThanOrEqual(844 * 0.7 + 1)
    await expect(commentsButton(page)).toBeVisible()
    await rowBy(page, 'Ben').tap()
    await expect(list(page)).toHaveCount(0)
    await expect(card(page)).toBeVisible()
  })
})

test('a row whose element is scrolled out of an inner container scrolls it into view and floats the card', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await openAs(page, project, person('Ann'), 'scroller.html')
  const item = page.locator('[data-testid="item-25"]')
  await item.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await postComment(page, '[data-testid="item-25"]', 'Wrong label here')
  await page.reload()
  await expect(commentButton(page)).toBeVisible()
  const pane = page.locator('#pane')
  expect(await pane.evaluate((el) => el.scrollTop)).toBe(0)
  await expect(pins(page)).toHaveCount(0)

  await openList(page)
  await expect(list(page).getByRole('heading', { name: 'Not on screen' })).toHaveCount(0)
  await rowBy(page, 'Ann').click()
  await expect(card(page)).toBeVisible()
  await expect(list(page).getByRole('textbox', { name: 'Search comments' })).toBeVisible()
  await expect(list(page)).not.toContainText('hidden right now')
  expect(await pane.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  const [p, i] = await Promise.all([boxOf(pane), boxOf(item)])
  expect(i.y).toBeGreaterThanOrEqual(p.y - 1)
  expect(i.y + i.height).toBeLessThanOrEqual(p.y + p.height + 1)
  await expect(pins(page)).toHaveCount(1)
  await settled(card(page))
  const [c, l, pin] = await Promise.all([
    boxOf(card(page)),
    boxOf(list(page)),
    boxOf(pins(page).first()),
  ])
  expect(overlaps(c, l)).toBe(false)
  expect(Math.abs(c.y - pin.y)).toBeLessThan(120)
})

test('going back to Open closes a resolved thread’s card; reopening keeps it', async ({ page }) => {
  const project = await newProject(page.request)
  const ben = person('Ben')
  const done = await seedThread(page.request, project, ben, { selector: GARDEN })
  const res = await apiClient(page.request, project, ben.device).post(
    `/threads/${done.id}/resolve`,
    {},
  )
  expect(res.status()).toBe(200)
  await openAs(page, project, person('Ann'))
  await openList(page)
  await status(page, 'Resolved').click()
  const faded = tack(page).locator('.pin.resolved')
  await faded.click()
  await expect(card(page).getByRole('button', { name: 'Reopen' })).toBeVisible()
  await status(page, 'Open').click()
  await expect(card(page)).toHaveCount(0)
  await expect(commentsButton(page)).toBeFocused()
  await expect(list(page)).toBeVisible()

  await status(page, 'Resolved').click()
  await faded.click()
  await card(page).getByRole('button', { name: 'Reopen' }).click()
  await expect(card(page).getByRole('button', { name: 'Resolve' })).toBeVisible()
  await status(page, 'Open').click()
  await expect(card(page)).toBeVisible()
  await expect(rowBy(page, 'Ben')).toBeVisible()
})

test('Escape closes the card before the list when focus is on a pin or on the page', async ({
  page,
}) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), { selector: COFFEE })
  await openAs(page, project, person('Ann'))
  await openList(page)
  await rowBy(page, 'Ben').click()
  await expect(card(page)).toBeVisible()
  await pinBy(page, 'Ben').focus()
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  await expect(list(page)).toBeVisible()
  await pinBy(page, 'Ben').focus()
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)

  await openList(page)
  await rowBy(page, 'Ben').click()
  await expect(card(page)).toBeVisible()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await expect(card(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  await expect(list(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)
  expect(
    await page.evaluate(() => (window as unknown as { __keys: string[] }).__keys),
  ).not.toContain('Escape')
})

test('your own reply after someone else’s leaves no unread dot', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), { selector: COFFEE })
  await openAs(page, project, person('Ann'))
  await openList(page)
  const row = rowBy(page, 'Ben')
  await expect(row.locator('.dot')).toHaveCount(1)
  await row.click()
  await card(page).getByRole('textbox', { name: 'Reply' }).fill('On it')
  await card(page).getByRole('button', { name: 'Send' }).click()
  await expect(card(page).locator('article.comment')).toHaveCount(2)
  await expect(row.locator('.dot')).toHaveCount(0)
  await page.reload()
  await openList(page)
  await expect(rowBy(page, 'Ben')).toContainText('2')
  await expect(rowBy(page, 'Ben').locator('.dot')).toHaveCount(0)
})

test('the list restores its scroll position after Back from a docked thread', async ({ page }) => {
  const project = await newProject(page.request)
  const ben = person('Ben')
  for (let i = 0; i < 10; i++) {
    await seedThread(page.request, project, ben, { selector: COFFEE, body: `Note ${i}` })
  }
  await seedThread(page.request, project, person('Cam'), {
    selector: '[data-testid="card-gone"]',
    text: 'Gone card',
  })
  await openAs(page, project, person('Ann'))
  await openList(page)
  const scroller = list(page).locator('.list-scroll')
  await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  const before = await scroller.evaluate((el) => el.scrollTop)
  expect(before).toBeGreaterThan(0)
  await rowBy(page, 'Cam').click()
  await list(page).getByRole('button', { name: 'Back' }).click()
  await expect(rowBy(page, 'Cam')).toBeFocused()
  expect(
    await list(page)
      .locator('.list-scroll')
      .evaluate((el) => el.scrollTop),
  ).toBe(before)
})

test('the list scrolls under the wheel on a page that cancels wheel events', async ({ page }) => {
  const project = await newProject(page.request)
  const ben = person('Ben')
  for (let i = 0; i < 12; i++) {
    await seedThread(page.request, project, ben, {
      selector: COFFEE,
      body: `Note ${i}`,
      pageUrl: `${FIXTURES}/wheel.html`,
    })
  }
  await openAs(page, project, person('Ann'), 'wheel.html')
  await openList(page)
  await expect(rows(page)).toHaveCount(12)
  const scroller = list(page).locator('.list-scroll')
  expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  const box = await boxOf(scroller)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, 400)
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(100)
  await page.mouse.move(box.x - 200, box.y + box.height / 2)
  await page.mouse.wheel(0, 100)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __wheels: number }).__wheels))
    .toBeGreaterThan(0)
})

test.describe('between phone and wide', () => {
  test.use({ viewport: { width: 660, height: 800 } })

  test('at 660 px the list is a bottom sheet and no card overlaps it', async ({ page }) => {
    const project = await newProject(page.request)
    await seedThread(page.request, project, person('Ben'), { selector: COFFEE })
    await openAs(page, project, person('Ann'))
    await openList(page)
    await settled(list(page))
    const box = await boxOf(list(page))
    expect(box.x).toBe(0)
    expect(box.width).toBe(660)
    expect(Math.round(box.y + box.height)).toBe(800)
    await pinBy(page, 'Ben').click()
    await expect(card(page)).toBeVisible()
    await expect(list(page)).toHaveCount(0)

    await page.keyboard.press('Escape')
    await openList(page)
    await rowBy(page, 'Ben').click()
    await expect(card(page)).toBeVisible()
    await expect(list(page)).toHaveCount(0)
  })
})

test('your name can be changed from the list, and your comments follow', async ({ page }) => {
  const project = await newProject(page.request)
  const ann = person('Ann')
  await seedThread(page.request, project, ann)
  await seedThread(page.request, project, person('Ben'), { selector: COFFEE })
  await openAs(page, project, ann)
  await openList(page)
  await expect(list(page)).toContainText('Commenting as Ann')

  const edit = list(page).getByRole('button', { name: 'Edit your name' })
  const field = list(page).getByRole('textbox', { name: 'Your name' })
  await edit.click()
  await expect(field).toBeFocused()
  await field.fill('Nope')
  await field.press('Escape')
  await expect(field).toHaveCount(0)
  await expect(list(page)).toContainText('Commenting as Ann')

  await edit.click()
  await field.fill('Anna')
  await field.press('Enter')
  await expect(list(page)).toContainText('Commenting as Anna')
  await expect(edit).toBeFocused()
  await expect(rowBy(page, 'Anna')).toBeVisible()
  await expect(rowBy(page, 'Ben')).toBeVisible()
  await expect(pinBy(page, 'Anna')).toBeVisible()

  expect(await page.evaluate(() => localStorage.getItem('tack:name'))).toBe('Anna')
  await page.reload()
  await openList(page)
  await expect(rowBy(page, 'Anna')).toBeVisible()
})

test('clicking the page leaves a thread open in the list', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), {
    selector: '[data-testid="never-there"]',
    body: 'Lost',
  })
  await openAs(page, project, person('Ann'))
  await openList(page)
  await rowBy(page, 'Ben').click()
  await expect(list(page).locator('article.comment')).toHaveText(/Lost/)
  await page.locator('h1').click()
  await expect(list(page).locator('article.comment')).toHaveText(/Lost/)
})

const link = (project: Project, path: string, id: string) => {
  const url = new URL(path, FIXTURES)
  url.searchParams.set('tack-key', project.key)
  url.searchParams.set('review', project.reviewCode)
  url.searchParams.set('tack', id)
  return url.toString()
}

test('Copy link gives a link that opens the thread on its state', async ({ browser, page }) => {
  const project = await newProject(page.request)
  const seeded = await seedThread(page.request, project, person('Ben'), {
    selector: '[data-testid="tall"]',
    body: 'Far down',
    pageUrl: `${FIXTURES}/states.html?state=b&tack-key=${project.key}`,
  })
  await page.addInitScript(() => {
    const w = window as unknown as { __copied: string }
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          w.__copied = text
        },
      },
    })
  })
  await openAs(page, project, person('Ann'), 'states.html', '&state=b')
  await page.mouse.wheel(0, 500)
  await expect(pins(page)).toBeInViewport()
  await pins(page).click()
  await card(page).getByRole('button', { name: 'More' }).click()
  await card(page).getByRole('button', { name: 'Copy link' }).click()
  await expect(card(page)).toContainText('Link copied')
  const copied = await page.evaluate(() => (window as unknown as { __copied: string }).__copied)
  expect(new URL(copied).searchParams.get('tack')).toBe(seeded.id)

  const context = await browser.newContext({ viewport: { width: 1280, height: 500 } })
  const fresh = await context.newPage()
  await fresh.goto(copied)
  await expect(card(fresh).locator('article.comment')).toHaveText(/Far down/)
  await expect(pins(fresh)).toBeInViewport()
  const url = new URL(fresh.url())
  expect(url.searchParams.get('state')).toBe('b')
  expect(url.searchParams.has('tack')).toBe(false)
  expect(url.searchParams.has('review')).toBe(false)
  await context.close()
})

test('Copy link shows the link when the clipboard is refused', async ({ page }) => {
  const project = await newProject(page.request)
  const seeded = await seedThread(page.request, project, person('Ben'))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('no')) },
    })
  })
  await openAs(page, project, person('Ann'))
  await pins(page).click()
  await card(page).getByRole('button', { name: 'More' }).click()
  await card(page).getByRole('button', { name: 'Copy link' }).click()
  const field = card(page).getByRole('textbox', { name: 'Link to this comment' })
  await expect(field).toHaveValue(new RegExp(`tack=${seeded.id}`))
  await expect(field).toBeFocused()
})

test('a link to a resolved thread opens it in the Resolved list', async ({ page }) => {
  const project = await newProject(page.request)
  const ben = person('Ben')
  const { id } = await seedThread(page.request, project, ben, { body: 'Done already' })
  await apiClient(page.request, project, ben.device).post(`/threads/${id}/resolve`, {})
  await page.goto(link(project, '/basic.html', id))
  await expect(card(page).locator('article.comment')).toHaveText(/Done already/)
  await expect(status(page, 'Resolved')).toBeChecked()
})

test('a link to a deleted thread says so', async ({ page }) => {
  const project = await newProject(page.request)
  const ben = person('Ben')
  const { id } = await seedThread(page.request, project, ben)
  await apiClient(page.request, project, ben.device).delete(`/threads/${id}`)
  await page.goto(link(project, '/basic.html', id))
  await expect(tack(page).getByRole('status')).toHaveText('That comment was deleted.')
})

test('a link waits for an element that renders late', async ({ page }) => {
  const project = await newProject(page.request)
  const { id } = await seedThread(page.request, project, person('Ben'), { selector: BOOKS })
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const el = document.querySelector('[data-testid="card-books"]') as HTMLElement
      const parent = el.parentElement as HTMLElement
      el.remove()
      setTimeout(() => parent.append(el), 1200)
    })
  })
  await page.goto(link(project, '/basic.html', id))
  await expect(card(page)).toBeVisible()
  await expect(list(page)).toHaveCount(0)
  await expect(pins(page)).toBeInViewport()
})

test('a link to a thread that is nowhere on the page opens it in the list', async ({ page }) => {
  const project = await newProject(page.request)
  const { id } = await seedThread(page.request, project, person('Ben'), {
    selector: '[data-testid="never-there"]',
    body: 'Lost',
  })
  await page.goto(link(project, '/basic.html', id))
  await expect(list(page).locator('article.comment')).toHaveText(/Lost/)
})

test('a row for another state arrives with its thread open', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), {
    selector: '[data-testid="shared"]',
    body: 'On state b',
    pageUrl: `${FIXTURES}/states.html?state=b&tack-key=${project.key}`,
  })
  await openAs(page, project, person('Ann'), 'states.html', '&state=a')
  await openList(page)
  await list(page).getByRole('link', { name: /^Ben,/ }).click()
  await expect(card(page).locator('article.comment')).toHaveText(/On state b/)
  expect(new URL(page.url()).searchParams.get('state')).toBe('b')
})

const ITEM = (n: number) => `[data-testid="item-${n}"]`
const inPane = async (page: Page, name: string) => {
  const [pane, pin] = await Promise.all([boxOf(page.locator('#pane')), boxOf(pinBy(page, name))])
  return pin.y + pin.height >= pane.y && pin.y + pin.height <= pane.y + pane.height + 1
}

test('Next reaches a comment scrolled out of an inner scroll area', async ({ page }) => {
  const project = await newProject(page.request)
  const pageUrl = `${FIXTURES}/scroller.html`
  await seedThread(page.request, project, person('Top'), { selector: ITEM(1), pageUrl })
  await seedThread(page.request, project, person('Low'), { selector: ITEM(25), pageUrl })
  await openAs(page, project, person('Dee'), 'scroller.html')
  await pinBy(page, 'Top').click()
  await card(page).getByRole('button', { name: 'Next comment' }).click()
  await expect(card(page).locator('article.comment')).toContainText('Low')
  await expect.poll(() => inPane(page, 'Low')).toBe(true)
})

test('a row scrolls to its pin on an element taller than its scroll area', async ({ page }) => {
  const project = await newProject(page.request)
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const tall = document.createElement('div')
      tall.dataset.testid = 'tall-inside'
      tall.style.height = '3000px'
      document.getElementById('pane')?.append(tall)
    })
  })
  await seedThread(page.request, project, person('Ben'), {
    selector: '[data-testid="tall-inside"]',
    pageUrl: `${FIXTURES}/scroller.html`,
  })
  await openAs(page, project, person('Ann'), 'scroller.html')
  await openList(page)
  await rowBy(page, 'Ben').click()
  await expect(card(page)).toBeVisible()
  await expect.poll(() => inPane(page, 'Ben')).toBe(true)
})

test('an open list notices an element that renders late', async ({ page }) => {
  const project = await newProject(page.request)
  await seedThread(page.request, project, person('Ben'), { selector: BOOKS })
  await openAs(page, project, person('Ann'), 'basic.html', '&tack-remove=card-books')
  await openList(page)
  await expect(list(page).getByRole('heading', { name: 'Not on screen' })).toBeVisible()
  await page.waitForTimeout(2500)
  await page.evaluate(() => {
    const card = document.createElement('li')
    card.dataset.testid = 'card-books'
    card.textContent = 'Book swap'
    document.querySelector('.cards')?.append(card)
  })
  await expect(pins(page)).toHaveCount(1)
  await expect(list(page).getByRole('heading', { name: 'Not on screen' })).toHaveCount(0)
  await expect(rowBy(page, 'Ben')).toBeVisible()
})
