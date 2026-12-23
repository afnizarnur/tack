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
const comments = (page: Page) => card(page).locator('article.comment')
const pin = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: new RegExp(`^Comment by ${name}`) })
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

    const owner = apiClient(page.request, project, OWNER)
    const [{ createdBy }] = (await (await owner.get('/threads')).json()).threads.filter(
      (t: { createdBy: { name: string } }) => t.createdBy.name === 'Nico',
    )
    expect((await owner.post('/blocks', { authorId: createdBy.id })).status()).toBe(204)

    await card(second.page).getByRole('button', { name: 'Send' }).click()
    await expect(card(second.page)).toContainText("You can't comment on this project.")
    await expect(card(second.page).getByRole('button', { name: 'Send' })).toHaveCount(0)
    await expect(card(second.page).getByRole('button', { name: 'Resolve' })).toHaveCount(0)
    await expect(reply).toHaveValue('Let me explain')

    const { blocked } = await (await owner.get('/blocks')).json()
    const entry = blocked.find((b: { email: string }) => b.email === nico.email)
    expect((await owner.delete(`/blocks/${entry.userId}`)).status()).toBe(204)

    await second.page.reload()
    await pin(second.page, 'Ann').click()
    await reply.fill('Thanks')
    await card(second.page).getByRole('button', { name: 'Send' }).click()
    await expect(comments(second.page)).toHaveCount(2)
  } finally {
    await second.context.close()
  }
})
