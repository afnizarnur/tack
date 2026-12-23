import { type APIRequestContext, expect, type Page, test } from '@playwright/test'
import {
  apiClient,
  FIXTURES,
  newProject,
  OWNER,
  openAsSecondPerson,
  openWithReview,
  type Project,
  type Reviewer,
  reviewer,
  tack,
} from './helpers'

const GARDEN = '[data-testid="card-garden"]'
const COFFEE = '[data-testid="card-coffee"]'
const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const list = (page: Page) => tack(page).getByRole('dialog', { name: 'Comments' })
const comments = (page: Page) => card(page).locator('article.comment')
const pin = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: new RegExp(`^Comment by ${name}`) })
const openList = (page: Page) =>
  tack(page)
    .getByRole('button', { name: /^Comments/ })
    .click()

async function seed(
  request: APIRequestContext,
  project: Project,
  who: Reviewer,
  selector = GARDEN,
): Promise<string> {
  const res = await apiClient(request, project, who).post('/threads', {
    pageUrl: `${FIXTURES}/basic.html`,
    anchor: { selector, text: '', index: 0, offsetX: 20, offsetY: 50 },
    element: { text: '', values: {}, markup: '' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'e2e',
    body: 'Too tight',
  })
  expect(res.status()).toBe(201)
  return (await res.json()).id
}

test("the owner can delete someone else's comment and thread", async ({ page }) => {
  const project = await newProject(page.request)
  const nico = reviewer('Nico')
  const id = await seed(page.request, project, nico)
  await apiClient(page.request, project, nico).post(`/threads/${id}/comments`, { body: 'Second' })
  await openWithReview(page, 'basic.html', { project, as: OWNER })
  await pin(page, 'Nico').click()
  await expect(comments(page)).toHaveCount(2)
  await comments(page).nth(1).hover()
  await expect(comments(page).nth(1).getByRole('button', { name: 'Edit' })).toHaveCount(0)
  await comments(page).nth(1).getByRole('button', { name: 'Delete' }).click()
  await comments(page).nth(1).locator('.confirm').getByRole('button', { name: 'Delete' }).click()
  await expect(comments(page)).toHaveCount(1)

  await card(page).getByRole('button', { name: 'More' }).click()
  await card(page).getByRole('button', { name: 'Delete thread' }).click()
  await card(page).locator('.confirm').getByRole('button', { name: 'Delete' }).click()
  await expect(pin(page, 'Nico')).toHaveCount(0)
})

test('anyone else sees no owner tools', async ({ page }) => {
  const project = await newProject(page.request)
  await seed(page.request, project, reviewer('Nico'))
  await openWithReview(page, 'basic.html', { project, as: reviewer('Ann') })
  await pin(page, 'Nico').click()
  await comments(page).first().hover()
  await expect(comments(page).first().getByRole('button', { name: 'Add reaction' })).toBeVisible()
  await expect(comments(page).first().getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await expect(
    comments(page)
      .first()
      .getByRole('button', { name: /^Block/ }),
  ).toHaveCount(0)
  await card(page).getByRole('button', { name: 'More' }).click()
  await expect(card(page).getByRole('button', { name: 'Copy link' })).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Delete thread' })).toHaveCount(0)
  await openList(page)
  await expect(list(page).getByText('Blocked people')).toHaveCount(0)
})

test('the owner cannot block themselves', async ({ page }) => {
  const project = await newProject(page.request)
  await seed(page.request, project, OWNER)
  await openWithReview(page, 'basic.html', { project, as: OWNER })
  await pin(page, 'Owner').click()
  await comments(page).first().hover()
  await expect(comments(page).first().getByRole('button', { name: 'Delete' })).toBeVisible()
  await expect(
    comments(page)
      .first()
      .getByRole('button', { name: /^Block/ }),
  ).toHaveCount(0)
})

test('a blocked person cannot post, keeps their text, and can post once unblocked', async ({
  page,
  browser,
}) => {
  const project = await newProject(page.request)
  const nico = reviewer('Nico')
  await seed(page.request, project, nico)
  await seed(page.request, project, reviewer('Ann'), COFFEE)
  const second = await openAsSecondPerson(browser, project, 'basic.html', nico)
  try {
    await pin(second.page, 'Ann').click()
    const reply = card(second.page).getByRole('textbox', { name: 'Reply' })
    await reply.fill('Let me explain')

    await openWithReview(page, 'basic.html', { project, as: OWNER })
    await pin(page, 'Nico').click()
    await comments(page).first().hover()
    await comments(page).first().getByRole('button', { name: 'Block Nico' }).click()
    const confirm = comments(page).first().locator('.confirm')
    await expect(confirm).toContainText(`Block Nico (${nico.email})? They can still read.`)
    await confirm.getByRole('button', { name: 'Block' }).click()
    await expect(confirm).toHaveCount(0)
    await expect(tack(page).getByRole('status')).toContainText('Nico is blocked.')

    await card(second.page).getByRole('button', { name: 'Send' }).click()
    await expect(card(second.page)).toContainText("You can't comment on this project.")
    await expect(card(second.page).getByRole('button', { name: 'Send' })).toHaveCount(0)
    await expect(card(second.page).getByRole('button', { name: 'Resolve' })).toHaveCount(0)
    await expect(reply).toHaveValue('Let me explain')

    await openList(page)
    const row = list(page).locator('.blocked-row', { hasText: nico.email })
    await expect(row).toContainText('Nico')
    await row.getByRole('button', { name: 'Unblock Nico' }).click()
    await expect(row).toHaveCount(0)

    await second.page.reload()
    await pin(second.page, 'Ann').click()
    await reply.fill('Thanks')
    await card(second.page).getByRole('button', { name: 'Send' }).click()
    await expect(comments(second.page)).toHaveCount(2)
  } finally {
    await second.context.close()
  }
})
