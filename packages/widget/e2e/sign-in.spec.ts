import { expect, type Page, test } from '@playwright/test'
import {
  API,
  apiClient,
  commentButton,
  FIXTURES,
  newProject,
  openWithReview,
  type Project,
  type Reviewer,
  reviewer,
  sessionFor,
  tack,
} from './helpers'

const GARDEN = '[data-testid="card-garden"]'
const PHOTO = 'https://lh3.googleusercontent.com/a/nico'

const composer = (page: Page) => tack(page).getByRole('dialog', { name: 'New comment' })
const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const list = (page: Page) => tack(page).getByRole('dialog', { name: 'Comments' })
const google = (within: ReturnType<typeof composer>) =>
  within.getByRole('button', { name: /Google/ })
const pin = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: new RegExp(`^Comment by ${name}`) })
const openList = (page: Page) =>
  tack(page)
    .getByRole('button', { name: /^Comments/ })
    .click()

async function pick(page: Page, selector = GARDEN) {
  await expect(commentButton(page)).toBeVisible()
  await page.keyboard.press('c')
  const box = await page.locator(selector).boundingBox()
  if (!box) throw new Error('no box')
  await page.mouse.click(box.x + 30, box.y + 30)
  await expect(composer(page)).toBeVisible()
}

async function chooseAccount(popup: Page, who: Reviewer) {
  await popup.getByLabel('Email').fill(who.email)
  await popup.getByLabel('Name').fill(who.name)
  await popup.getByLabel('Picture').fill(who.picture ?? '')
  const closed = popup.waitForEvent('close')
  await popup.getByRole('button', { name: 'Continue' }).click()
  await closed
}

async function signIn(page: Page, within: ReturnType<typeof composer>, who: Reviewer) {
  const popup = page.waitForEvent('popup')
  await google(within).click()
  await chooseAccount(await popup, who)
}

async function seed(page: Page, project: Project, who: Reviewer) {
  const res = await apiClient(page.request, project, who).post('/threads', {
    pageUrl: `${FIXTURES}/basic.html`,
    anchor: { selector: GARDEN, text: '', index: 0, offsetX: 20, offsetY: 50 },
    element: { text: '', values: {}, markup: '' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'e2e',
    body: 'Too tight',
  })
  expect(res.status()).toBe(201)
  return (await res.json()) as { id: string; anchor: unknown }
}

function countWrites(page: Page) {
  const writes: string[] = []
  page.on('request', (r) => {
    if (r.url().startsWith(`${API}/v1/`) && !['GET', 'OPTIONS'].includes(r.method())) {
      writes.push(`${r.method()} ${new URL(r.url()).pathname}`)
    }
  })
  return writes
}

test('write first, sign in, and the text is still there to post', async ({ page }) => {
  await page.context().route(PHOTO, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1H0z"/></svg>',
    }),
  )
  await openWithReview(page, 'basic.html', { as: null })
  const writes = countWrites(page)
  await pick(page)
  const body = composer(page).getByRole('textbox', { name: 'Comment', exact: true })
  await body.fill('Too tight')
  await expect(composer(page).getByRole('button', { name: 'Post' })).toHaveCount(0)
  await body.press('Control+Enter')
  await expect(google(composer(page))).toBeFocused()

  await signIn(page, composer(page), { ...reviewer('Nico'), picture: PHOTO })
  await expect(composer(page).getByRole('button', { name: 'Post' })).toBeEnabled()
  await expect(body).toHaveValue('Too tight')
  expect(writes).toEqual(['POST /v1/session'])

  await composer(page).getByRole('button', { name: 'Post' }).click()
  await expect(card(page).locator('article.comment')).toContainText('Nico')
  await expect(pin(page, 'Nico').locator('img')).toHaveAttribute('src', PHOTO)
  await page.reload()
  await openList(page)
  await expect(list(page).locator('.account-row')).toContainText('Nico')
})

test('cancelling at Google keeps the text and lets you try again', async ({ page }) => {
  await openWithReview(page, 'basic.html', { as: null })
  await pick(page)
  const body = composer(page).getByRole('textbox', { name: 'Comment', exact: true })
  await body.fill('Keep me')
  const popup = page.waitForEvent('popup')
  await google(composer(page)).click()
  await expect(google(composer(page))).toHaveText('Waiting for Google')
  const closed = (await popup).waitForEvent('close')
  await (await popup).getByRole('button', { name: 'Cancel' }).click()
  await closed
  await expect(google(composer(page))).toHaveText('Continue with Google')
  await expect(composer(page).getByRole('alert')).toHaveCount(0)
  await expect(body).toHaveValue('Keep me')
  await signIn(page, composer(page), reviewer('Nico'))
  await expect(composer(page).getByRole('button', { name: 'Post' })).toBeEnabled()
})

test('closing the window yourself does not get you stuck', async ({ page }) => {
  await openWithReview(page, 'basic.html', { as: null })
  await pick(page)
  const popup = page.waitForEvent('popup')
  await google(composer(page)).click()
  await (await popup).close()
  await signIn(page, composer(page), reviewer('Nico'))
  await expect(composer(page).getByRole('button', { name: 'Post' })).toBeVisible()
})

test('a blocked window is explained', async ({ page }) => {
  await openWithReview(page, 'basic.html', { as: null })
  await pick(page)
  await page.evaluate(() => {
    window.open = () => null
  })
  await google(composer(page)).click()
  await expect(composer(page).getByRole('alert')).toHaveText(
    'Your browser blocked the sign-in window. Allow pop-ups for this page and try again.',
  )
})

test('another tab signs in and out with you, and keeps a half-typed reply', async ({ page }) => {
  const project = await newProject(page.request)
  await seed(page, project, reviewer('Ann'))
  await openWithReview(page, 'basic.html', { project, as: null })
  const other = await page.context().newPage()
  await openWithReview(other, 'basic.html', { project, as: null })
  await pin(other, 'Ann').click()
  const reply = card(other).getByRole('textbox', { name: 'Reply' })
  await reply.fill('Half typed')
  const writes = countWrites(other)

  await openList(page)
  await signIn(page, list(page), reviewer('Nico'))
  await expect(list(page).locator('.account-row')).toContainText('Nico')
  await expect(card(other).getByRole('button', { name: 'Send' })).toBeVisible()
  await expect(reply).toHaveValue('Half typed')

  await list(page).getByRole('button', { name: 'Sign out' }).click()
  await expect(google(list(page))).toBeVisible()
  await expect(google(card(other))).toBeVisible()
  await expect(reply).toHaveValue('Half typed')
  // Someone who signs in may bring the way a pin is found up to date. The reply is what must not go.
  expect(writes.filter((write) => !write.endsWith('/position'))).toEqual([])
})

test('signed out, you can read, and only what you can start is offered', async ({ page }) => {
  const project = await newProject(page.request)
  const thread = await seed(page, project, reviewer('Ann'))
  await openWithReview(page, 'basic.html', { project, as: null })
  const writes = countWrites(page)
  const box = await pin(page, 'Ann').boundingBox()
  if (!box) throw new Error('no pin')
  await page.mouse.move(box.x + 14, box.y + 14)
  await page.mouse.down()
  await page.mouse.move(box.x + 200, box.y + 100, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await pin(page, 'Ann').boundingBox())?.x).toBe(box.x)

  if (!(await card(page).isVisible())) await pin(page, 'Ann').click()
  await expect(card(page).locator('article.comment')).toHaveText(/Too tight/)
  await expect(card(page).getByRole('button', { name: 'Resolve' })).toHaveCount(0)
  await card(page).locator('article.comment').hover()
  await expect(card(page).getByRole('button', { name: 'Add reaction' })).toHaveCount(0)
  await expect(google(card(page))).toHaveCount(1)
  await card(page).getByRole('button', { name: 'More' }).click()
  await expect(card(page).getByRole('button', { name: 'Copy link' })).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Place on page' })).toHaveCount(0)
  expect(writes).toEqual([])
  const after = await (await apiClient(page.request, project).get(`/threads/${thread.id}`)).json()
  expect(after.anchor.selector).toBe(GARDEN)
})

test('a sign-in that ended while you wrote keeps the text', async ({ page }) => {
  const project = await newProject(page.request)
  const nico = reviewer('Nico')
  await openWithReview(page, 'basic.html', { project, as: nico })
  await pick(page)
  const body = composer(page).getByRole('textbox', { name: 'Comment', exact: true })
  await body.fill('Do not lose me')
  await page.request.delete(`${API}/v1/session`, {
    headers: {
      'X-Tack-Key': project.key,
      'X-Tack-Review': project.reviewCode,
      'X-Tack-Device': crypto.randomUUID(),
      'X-Tack-Session-Key': await sessionFor(page.request, project, nico),
      Origin: FIXTURES,
    },
  })
  await composer(page).getByRole('button', { name: 'Post' }).click()
  await expect(google(composer(page))).toBeVisible()
  await expect(composer(page).getByRole('alert')).toHaveText(
    'Your sign-in ended. Sign in again to post.',
  )
  await expect(body).toHaveValue('Do not lose me')
  await signIn(page, composer(page), nico)
  await composer(page).getByRole('button', { name: 'Post' }).click()
  await expect(pin(page, 'Nico')).toBeVisible()
})

test('you can edit your comment from a second browser', async ({ page, browser }) => {
  const project = await newProject(page.request)
  const nico = reviewer('Nico')
  await seed(page, project, nico)
  const context = await browser.newContext()
  try {
    const second = await context.newPage()
    await openWithReview(second, 'basic.html', { project, as: null })
    await openList(second)
    await signIn(second, list(second), nico)
    await expect(list(second).locator('.account-row')).toContainText('Nico')
    await list(second).getByRole('button', { name: 'Close' }).click()
    await pin(second, 'Nico').click()
    await card(second).locator('article.comment').hover()
    await card(second).getByRole('button', { name: 'Edit' }).click()
    await card(second).getByRole('textbox', { name: 'Edit comment' }).fill('Still too tight')
    await card(second).getByRole('button', { name: 'Save' }).click()
    await expect(card(second).locator('.comment-body')).toHaveText('Still too tight')
  } finally {
    await context.close()
  }
})

test('asks for a photo without saying which page it is on', async ({ page }) => {
  const referers: (string | undefined)[] = []
  await page.route(PHOTO, async (route) => {
    referers.push((await route.request().allHeaders()).referer)
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1H0z"/></svg>',
    })
  })
  const project = await newProject(page.request)
  await seed(page, project, { ...reviewer('Nico'), picture: PHOTO })
  await openWithReview(page, 'basic.html', { project, as: null })
  await expect(pin(page, 'Nico').locator('img')).toBeVisible()
  await expect.poll(() => referers.length).toBeGreaterThan(0)
  expect(referers.every((referer) => !referer)).toBe(true)
})

test('a photo that will not load leaves the initials', async ({ page }) => {
  await page.route(PHOTO, (route) => route.abort())
  const project = await newProject(page.request)
  await seed(page, project, { ...reviewer('Nico'), picture: PHOTO })
  await openWithReview(page, 'basic.html', { project, as: null })
  await expect(pin(page, 'Nico')).toHaveText('N')
  await expect(pin(page, 'Nico').locator('img')).toHaveCount(0)
})
