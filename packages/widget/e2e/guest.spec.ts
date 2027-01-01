import { expect, type Locator, type Page, test } from '@playwright/test'
import {
  commentButton,
  FIXTURES,
  GUESTS_API,
  guestClient,
  newProject,
  openWithReview,
  type Project,
  tack,
} from './helpers'

const GARDEN = '[data-testid="card-garden"]'

const composer = (page: Page) => tack(page).getByRole('dialog', { name: 'New comment' })
const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const list = (page: Page) => tack(page).getByRole('dialog', { name: 'Comments' })
const account = (page: Page) => list(page).locator('.account-row')
const nameField = (within: Locator) => within.getByRole('textbox', { name: 'Your name' })
const commentField = (page: Page) =>
  composer(page).getByRole('textbox', { name: 'Comment', exact: true })
const post = (page: Page) => composer(page).getByRole('button', { name: 'Post' })
const openList = (page: Page) =>
  tack(page)
    .getByRole('button', { name: /^Comments/ })
    .click()

const open = (page: Page, project?: Project, fixture = 'basic.html') =>
  openWithReview(page, fixture, { api: 'guests', project })

async function pick(page: Page, selector = GARDEN) {
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  const box = await page.locator(selector).boundingBox()
  if (!box) throw new Error('no box')
  await page.mouse.click(box.x + 30, box.y + 30)
  await expect(composer(page)).toBeVisible()
}

async function comment(page: Page, name: string, body = 'Too tight') {
  await pick(page)
  await commentField(page).fill(body)
  await nameField(composer(page)).fill(name)
  await post(page).click()
  await expect(card(page).locator('article.comment')).toContainText(body)
}

function countWrites(page: Page) {
  const writes: string[] = []
  page.on('request', (r) => {
    if (r.url().startsWith(`${GUESTS_API}/v1/`) && !['GET', 'OPTIONS'].includes(r.method())) {
      writes.push(`${r.method()} ${new URL(r.url()).pathname}`)
    }
  })
  return writes
}

async function seed(page: Page, project: Project, name = 'Ben') {
  const res = await (await guestClient(page.request, project, name)).post('/threads', {
    pageUrl: `${FIXTURES}/basic.html`,
    anchor: { selector: GARDEN, text: '', index: 0, offsetX: 20, offsetY: 50 },
    element: { text: '', values: {}, markup: '' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'e2e',
    body: 'Is this final?',
  })
  expect(res.status()).toBe(201)
}

test('write, type a name and post, all at once', async ({ page }) => {
  const writes = countWrites(page)
  let popups = 0
  page.on('popup', () => popups++)
  await open(page)
  await pick(page)
  await expect(commentField(page)).toBeFocused()
  await expect(composer(page).getByRole('button', { name: /Google/ })).toHaveCount(0)
  await commentField(page).fill('Too tight')
  await expect(post(page)).toBeDisabled()
  await commentField(page).press('Control+Enter')
  await expect(nameField(composer(page))).toBeFocused()
  expect(writes).toEqual([])

  await nameField(composer(page)).fill('Maya')
  await expect(post(page)).toBeEnabled()
  await nameField(composer(page)).press('Enter')
  await expect(card(page).locator('article.comment')).toContainText('Maya')
  await expect(card(page).locator('article.comment')).not.toContainText('Guest')
  expect(writes).toEqual(['POST /v1/guest', 'POST /v1/threads'])
  expect(popups).toBe(0)
})

test('the name comes before the text, for a comment and for a reply', async ({ page }) => {
  const project = await newProject(page.request)
  await seed(page, project)
  await open(page, project)
  const top = async (field: Locator) => (await field.boundingBox())?.y ?? Number.NaN
  await tack(page)
    .getByRole('button', { name: /^Comment by Ben/ })
    .click()
  const reply = card(page).getByRole('textbox', { name: 'Reply' })
  await expect(reply).toBeVisible()
  expect(await top(nameField(card(page)))).toBeLessThan(await top(reply))
  await nameField(card(page)).press('Tab')
  await expect(reply).toBeFocused()
  await page.keyboard.press('Escape')

  await pick(page, '[data-testid="card-coffee"]')
  await expect(commentField(page)).toBeFocused()
  expect(await top(nameField(composer(page)))).toBeLessThan(await top(commentField(page)))
})

test('the name lines up with the text below it', async ({ page }) => {
  const project = await newProject(page.request)
  await seed(page, project)
  await open(page, project)
  const textStart = (field: Locator) =>
    field.evaluate(
      (el) => el.getBoundingClientRect().x + Number.parseFloat(getComputedStyle(el).paddingLeft),
    )
  await tack(page)
    .getByRole('button', { name: /^Comment by Ben/ })
    .click()
  const reply = card(page).getByRole('textbox', { name: 'Reply' })
  await expect(reply).toBeVisible()
  await expect
    .poll(async () => (await textStart(nameField(card(page)))) - (await textStart(reply)))
    .toBeCloseTo(0, 1)
  await page.keyboard.press('Escape')

  await pick(page, '[data-testid="card-coffee"]')
  await expect
    .poll(
      async () =>
        (await textStart(nameField(composer(page)))) - (await textStart(commentField(page))),
    )
    .toBeCloseTo(0, 1)
})

test('is still known after a reload, and can edit the comment', async ({ page }) => {
  await open(page)
  await comment(page, 'Maya')
  await page.reload()
  await tack(page)
    .getByRole('button', { name: /^Comment by Maya/ })
    .click()
  const row = card(page).locator('article.comment')
  await row.hover()
  await row.getByRole('button', { name: 'Edit' }).click()
  await row.getByRole('textbox').fill('Much too tight')
  await row.getByRole('button', { name: 'Save' }).click()
  await expect(row).toContainText('Much too tight')
  await expect(row).toContainText('edited')
})

test('replies in the thread of someone else', async ({ page }) => {
  const project = await newProject(page.request)
  await seed(page, project)
  await open(page, project)
  await tack(page)
    .getByRole('button', { name: /^Comment by Ben/ })
    .click()
  await expect(card(page).getByRole('button', { name: 'Add reaction' })).toHaveCount(0)
  const reply = card(page).getByRole('textbox', { name: 'Reply' })
  await reply.fill('Not yet')
  await reply.press('Enter')
  await expect(nameField(card(page))).toBeFocused()
  await nameField(card(page)).fill('Maya')
  await nameField(card(page)).press('Enter')
  await expect(card(page).locator('article.comment')).toHaveCount(2)
  await expect(card(page).locator('article.comment').last()).toContainText('Maya')
  await expect(nameField(card(page))).toHaveCount(0)
  await expect(reply).toHaveValue('')
})

test('a name saved in the list turns the other buttons on', async ({ page }) => {
  const project = await newProject(page.request)
  await seed(page, project)
  await open(page, project)
  await openList(page)
  await expect(account(page).getByRole('button', { name: 'Save' })).toBeDisabled()
  await nameField(account(page)).fill('Maya')
  await account(page).getByRole('button', { name: 'Save' }).click()
  await expect(account(page).locator('.account-name')).toHaveText('Maya')
  await expect(account(page).getByRole('button', { name: 'Sign out' })).toHaveCount(0)
  await list(page).getByText('Is this final?').click()
  await expect(tack(page).getByRole('button', { name: 'Resolve' })).toBeVisible()
  await expect(tack(page).getByRole('button', { name: 'Add reaction' })).toHaveCount(1)
})

test('the name is filled in on the next prototype, and sent only with a comment', async ({
  page,
}) => {
  await open(page)
  await comment(page, 'Maya')
  const writes = countWrites(page)
  await open(page)
  await pick(page)
  await expect(nameField(composer(page))).toHaveValue('Maya')
  await commentField(page).fill('Here too')
  expect(writes).toEqual([])
  await post(page).click()
  await expect(card(page).locator('article.comment')).toContainText('Here too')
  expect(writes).toEqual(['POST /v1/guest', 'POST /v1/threads'])
})

test('changing the name changes it on earlier comments', async ({ page }) => {
  await open(page)
  await comment(page, 'Maya')
  await openList(page)
  const change = account(page).getByRole('button', { name: 'Change name' })
  await change.click()
  await expect(nameField(account(page))).toBeFocused()
  await nameField(account(page)).fill('Nobody')
  await nameField(account(page)).press('Escape')
  await expect(account(page).locator('.account-name')).toHaveText('Maya')
  await expect(change).toBeFocused()
  await expect(list(page)).toBeVisible()

  await change.click()
  await expect(nameField(account(page))).toHaveValue('Maya')
  await nameField(account(page)).fill('Maya L')
  await nameField(account(page)).press('Enter')
  await expect(account(page).locator('.account-name')).toHaveText('Maya L')
  await expect(change).toBeFocused()
  await expect(tack(page).getByRole('button', { name: /^Comment by Maya L/ })).toBeVisible()
})

test('a forgotten guest can still save the name they were changing to', async ({ page }) => {
  await open(page)
  await comment(page, 'Maya')
  await openList(page)
  await account(page).getByRole('button', { name: 'Change name' }).click()
  await nameField(account(page)).fill('Maya L')
  await page.route(`${GUESTS_API}/v1/guest`, (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 403,
          headers: { 'Access-Control-Allow-Origin': FIXTURES },
          json: { error: 'sign_in_required' },
        })
      : route.continue(),
  )
  await page.route(`${GUESTS_API}/v1/boot`, async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), me: null } })
  })
  await account(page).getByRole('button', { name: 'Save' }).click()
  await expect(account(page).getByRole('alert')).toBeVisible()
  await expect(async () => {
    await account(page).getByRole('button', { name: 'Save' }).click({ timeout: 2000 })
    await expect(account(page).locator('.account-name')).toHaveText('Maya L', { timeout: 2000 })
  }).toPass({ timeout: 16_000 })
})

test('saving a name does not pull focus from what you type next', async ({ page }) => {
  await open(page)
  await openList(page)
  await page.route(`${GUESTS_API}/v1/guest`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400))
    await route.continue()
  })
  await nameField(account(page)).fill('Maya')
  await account(page).getByRole('button', { name: 'Save' }).click()
  const search = list(page).getByRole('textbox', { name: 'Search comments' })
  await search.fill('gar')
  await expect(account(page).locator('.account-name')).toHaveText('Maya')
  await expect(search).toBeFocused()
})

test('a second tab is the same guest', async ({ page, context }) => {
  const project = await open(page)
  const second = await context.newPage()
  await open(second, project)
  await openList(second)
  await expect(nameField(account(second))).toBeVisible()
  await comment(page, 'Maya')
  await expect(account(second).locator('.account-name')).toHaveText('Maya')
  const writes = countWrites(second)
  await list(second).getByRole('button', { name: 'Close' }).click()
  await pick(second, 'h1')
  await expect(nameField(composer(second))).toHaveCount(0)
  await commentField(second).fill('From here')
  await post(second).click()
  await expect(card(second).locator('article.comment')).toContainText('From here')
  expect(writes).toEqual(['POST /v1/threads'])
})

test('a comment that fails keeps the text, and the name is not sent twice', async ({ page }) => {
  await open(page)
  const writes = countWrites(page)
  let failing = true
  await page.route(`${GUESTS_API}/v1/threads`, (route) =>
    failing && route.request().method() === 'POST' ? route.abort() : route.continue(),
  )
  await pick(page)
  await commentField(page).fill('Too tight')
  await nameField(composer(page)).fill('Maya')
  await post(page).click()
  await expect(composer(page).getByRole('alert')).toHaveText("Couldn't save. Try again.")
  await expect(commentField(page)).toHaveValue('Too tight')
  failing = false
  await post(page).click()
  await expect(card(page).locator('article.comment')).toContainText('Maya')
  expect(writes.filter((w) => w === 'POST /v1/guest')).toHaveLength(1)
})

test('a name that cannot be saved says so and keeps everything', async ({ page }) => {
  await open(page)
  await page.route(`${GUESTS_API}/v1/guest`, (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue(),
  )
  await pick(page)
  await commentField(page).fill('Too tight')
  await nameField(composer(page)).fill('Maya')
  await post(page).click()
  await expect(composer(page).getByRole('alert')).toHaveText("Couldn't save your name. Try again.")
  await expect(commentField(page)).toHaveValue('Too tight')
  await expect(nameField(composer(page))).toHaveValue('Maya')
})

test('a long name fits on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await comment(page, 'W'.repeat(60))
  const fits = (el: Locator) =>
    el.evaluate((node) => {
      const wide = [node, ...node.querySelectorAll('*')].filter(
        (e) => e.getBoundingClientRect().right > innerWidth + 1,
      )
      return wide.map((e) => e.className)
    })
  expect(await fits(card(page))).toEqual([])
  await page.keyboard.press('Escape')
  await openList(page)
  await list(page).getByRole('button', { name: 'More' }).click()
  await expect(account(page).locator('.account-name')).toBeVisible()
  expect(await fits(list(page))).toEqual([])
})
