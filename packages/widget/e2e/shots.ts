import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { commentButton, FIXTURES, guestClient, newProject, openWithReview, tack } from './helpers'
import {
  DESKTOP,
  listProject,
  openList,
  openThread,
  people,
  pinsProject,
  SCHEMES,
  type Scheme,
  servePhotos,
  settle,
  threadProject,
  viewAs,
} from './seed'

const dir = process.env.TACK_SHOTS_DIR ?? join(import.meta.dirname, '..', 'test-results', 'shots')

const shot = (page: Page, name: string, scheme: Scheme) =>
  page.screenshot({ animations: 'disabled', path: join(dir, `${name}-${scheme}.png`) })

for (const scheme of SCHEMES) {
  test.describe(scheme, () => {
    test.use({ viewport: DESKTOP, deviceScaleFactor: 2 })

    test(`toolbar and comment mode, ${scheme}`, async ({ page }) => {
      const setup = await pinsProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await page.mouse.move(1, 1)
      await shot(page, '01-toolbar', scheme)
      await page.keyboard.press('c')
      const box = await page.locator('[data-testid="card-garden"] h2').boundingBox()
      if (!box) throw new Error('heading has no box')
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await expect(tack(page).locator('.pin.follow')).toBeVisible()
      await shot(page, '02-comment-mode', scheme)
    })

    test(`pins, ${scheme}`, async ({ page }) => {
      const setup = await pinsProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await expect(tack(page).getByRole('button', { name: '2 comments' })).toBeVisible()
      await tack(page)
        .getByRole('button', { name: /^Comments, \d+ open/ })
        .click()
      const list = tack(page).getByRole('dialog', { name: 'Comments' })
      await list.getByRole('radio', { name: 'Resolved' }).click()
      await expect(tack(page).locator('.pin.resolved')).toHaveCount(1)
      await expect(tack(page).locator('.avatar.agent')).toHaveCount(1)
      await page.mouse.move(1, 1)
      await shot(page, '03-pins', scheme)
    })

    test(`faded and open pins, ${scheme}`, async ({ page }) => {
      const setup = await pinsProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await page.waitForTimeout(2500)
      await page.locator('[data-testid="card-coffee"]').evaluate((el) => {
        const gap = document.createElement('li')
        gap.style.height = `${(el as HTMLElement).offsetHeight}px`
        el.replaceWith(gap)
      })
      await expect(tack(page).locator('.pin.faded').first()).toBeVisible()
      await tack(page)
        .getByRole('button', { name: /^Comment by Rodrigo/ })
        .first()
        .click()
      const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
      await expect(card.locator('article.comment').first()).toBeVisible()
      await card.getByRole('button', { name: 'More' }).click()
      await settle(card)
      await shot(page, '16-open-and-faded-pins', scheme)
    })

    test(`composer, signed out, ${scheme}`, async ({ page }) => {
      const project = await newProject(page.request)
      await viewAs(page, scheme, null, project)
      await page.keyboard.press('c')
      const box = await page.locator('[data-testid="card-garden"]').boundingBox()
      if (!box) throw new Error('card has no box')
      await page.mouse.click(box.x + 40, box.y + 30)
      await tack(page)
        .getByRole('textbox', { name: 'Comment', exact: true })
        .fill('Should this say “Garden starter kit”? “Garden kit” sounds like tools only.')
      await expect(tack(page).getByRole('button', { name: 'Continue with Google' })).toBeVisible()
      await settle(tack(page).getByRole('dialog', { name: 'New comment' }))
      await shot(page, '04-composer-signed-out', scheme)
    })

    test(`composer, signed in, ${scheme}`, async ({ page }) => {
      const project = await newProject(page.request)
      await viewAs(page, scheme, people().rodrigo, project)
      await page.keyboard.press('c')
      const box = await page.locator('[data-testid="card-garden"]').boundingBox()
      if (!box) throw new Error('card has no box')
      await page.mouse.click(box.x + 40, box.y + 30)
      const composer = tack(page).getByRole('dialog', { name: 'New comment' })
      await composer
        .getByRole('textbox', { name: 'Comment', exact: true })
        .fill('Should this say “Garden starter kit”? “Garden kit” sounds like tools only.')
      await settle(composer)
      await shot(page, '17-composer-signed-in', scheme)
    })

    test(`thread, signed out, ${scheme}`, async ({ page }) => {
      const setup = await threadProject(page.request)
      await viewAs(page, scheme, null, setup.project)
      await tack(page)
        .getByRole('button', { name: /^Comment by Nico/ })
        .click()
      const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
      await expect(card.locator('article.comment')).toHaveCount(3)
      await settle(card)
      await shot(page, '18-thread-signed-out', scheme)
    })

    test(`list, signed out, ${scheme}`, async ({ page }) => {
      const setup = await listProject(page.request)
      await viewAs(page, scheme, null, setup.project)
      await tack(page)
        .getByRole('button', { name: /^Comments, \d+ open/ })
        .click()
      const list = tack(page).getByRole('dialog', { name: 'Comments' })
      await expect(list.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
      await settle(list)
      await shot(page, '19-list-signed-out', scheme)
    })

    test(`thread, ${scheme}`, async ({ page }) => {
      const card = await openThread(page, scheme)
      const rows = card.locator('article.comment')
      await rows.nth(2).hover()
      await rows.nth(2).getByRole('button', { name: 'Add reaction' }).click()
      await expect(card.getByRole('toolbar', { name: 'Reactions' })).toBeVisible()
      await card.locator('.thread-scroll').evaluate((el) => {
        el.scrollTop = 0
      })
      await rows.nth(1).hover()
      await expect(rows.nth(1).locator('.comment-tools')).toHaveCSS('opacity', '1')
      await shot(page, '05-thread', scheme)
    })

    test(`comments list, ${scheme}`, async ({ page }) => {
      const list = await openList(page, scheme, await listProject(page.request))
      await expect(list.locator('.list-row')).toHaveCount(7)
      await expect(list.locator('.dot')).toHaveCount(1)
      await expect(list.getByRole('heading', { name: 'Not on screen' })).toBeVisible()
      await expect(list.getByRole('heading', { name: 'Other pages' })).toBeVisible()
      await page.mouse.move(1, 1)
      await shot(page, '07-list', scheme)
    })

    test(`comments list with a thread, ${scheme}`, async ({ page }) => {
      const list = await openList(page, scheme, await listProject(page.request))
      await list.getByRole('button', { name: /^Nico, .*card padding/ }).click()
      const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
      await expect(card.locator('article.comment')).toHaveCount(3)
      await settle(card)
      await page.mouse.move(1, 1)
      await shot(page, '08-list-with-thread', scheme)
    })
  })

  test.describe(`phone, ${scheme}`, () => {
    test.use({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    })

    test(`comments sheet, ${scheme}`, async ({ page }) => {
      const list = await openList(page, scheme, await listProject(page.request))
      await expect(list.locator('.list-row')).toHaveCount(7)
      await shot(page, '09-list-phone', scheme)
    })

    test(`phone toolbar, ${scheme}`, async ({ page }) => {
      const setup = await pinsProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await expect(tack(page).getByRole('button', { name: 'Comment by Nico' })).toBeVisible()
      await shot(page, '10-phone-toolbar', scheme)
    })

    test(`phone comment mode, element selected, ${scheme}`, async ({ page }) => {
      const setup = await pinsProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await commentButton(page).tap()
      const box = await page.locator('[data-testid="card-books"] h2').boundingBox()
      if (!box) throw new Error('heading has no box')
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      const composer = tack(page).getByRole('dialog', { name: 'New comment' })
      await expect(composer).toBeVisible()
      await composer
        .getByRole('textbox', { name: 'Comment', exact: true })
        .fill('Add the date of the first swap here.')
      await settle(composer)
      await shot(page, '11-phone-comment-mode-selected', scheme)
    })

    test(`phone thread sheet, ${scheme}`, async ({ page }) => {
      const setup = await threadProject(page.request)
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await tack(page).getByRole('button', { name: 'Comment by Nico' }).tap()
      const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
      await expect(card.locator('article.comment')).toHaveCount(3)
      await settle(card)
      await shot(page, '12-phone-thread-sheet', scheme)
    })

    test(`phone list sheet, ${scheme}`, async ({ page }) => {
      const setup = await listProject(page.request)
      await page.addInitScript(
        ({ key, seen }) => localStorage.setItem(`tack:seen:${key}`, JSON.stringify(seen)),
        { key: setup.project.key, seen: setup.seen },
      )
      await viewAs(page, scheme, setup.who.rodrigo, setup.project)
      await tack(page)
        .getByRole('button', { name: /^Comments, \d+ open/ })
        .tap()
      const list = tack(page).getByRole('dialog', { name: 'Comments' })
      await expect(list.locator('.list-row')).toHaveCount(7)
      await settle(list)
      await shot(page, '13-phone-list-sheet', scheme)
    })
  })

  test.describe(`desktop extras, ${scheme}`, () => {
    test.use({ viewport: DESKTOP, deviceScaleFactor: 2 })

    test(`commenting in a native dialog, ${scheme}`, async ({ page }) => {
      const project = await newProject(page.request)
      const who = people()
      await page.emulateMedia({ colorScheme: scheme })
      await servePhotos(page)
      await openWithReview(page, 'dialogs.html', { project, as: who.rodrigo })
      await expect(commentButton(page)).toBeVisible()
      await page.locator('#open-native').click()
      await expect(page.locator('#native')).toBeVisible()
      await page.keyboard.press('c')
      const box = await page.locator('#native-text').boundingBox()
      if (!box) throw new Error('text has no box')
      await page.mouse.click(box.x + 40, box.y + box.height / 2)
      const composer = tack(page).getByRole('dialog', { name: 'New comment' })
      await composer
        .getByRole('textbox', { name: 'Comment', exact: true })
        .fill('Which emails? Say “new ventures and results”.')
      await settle(composer)
      await shot(page, '14-dialog-native', scheme)
    })

    test(`card with close, ${scheme}`, async ({ page }) => {
      const card = await openThread(page, scheme)
      await page.mouse.move(1, 1)
      await expect(card.getByRole('button', { name: 'Close' })).toBeVisible()
      await shot(page, '15-card-with-close', scheme)
    })
  })
}

const PHONE = { width: 390, height: 844 }

for (const scheme of SCHEMES) {
  for (const [size, viewport] of [
    ['desktop', DESKTOP],
    ['phone', PHONE],
  ] as const) {
    test.describe(`guests, ${scheme}, ${size}`, () => {
      test.use({ viewport, deviceScaleFactor: 2, colorScheme: scheme })

      const GARDEN = '[data-testid="card-garden"]'

      async function openAsGuest(page: Page) {
        const project = await newProject(page.request)
        const ben = await guestClient(page.request, project, 'Ben Ode')
        const res = await ben.post('/threads', {
          pageUrl: `${FIXTURES}/basic.html`,
          anchor: { selector: GARDEN, text: '', index: 0, offsetX: 20, offsetY: 50 },
          element: { text: 'Garden kit', values: {}, markup: '' },
          viewport,
          theme: 'light',
          userAgent: 'shots',
          body: 'This card feels tighter than the others. Is the padding smaller here?',
        })
        expect(res.status()).toBe(201)
        await openWithReview(page, 'basic.html', { api: 'guests', project })
        await expect(commentButton(page)).toBeVisible()
      }

      const field = (page: Page) => tack(page).getByRole('textbox', { name: 'Your name' })

      test('composer', async ({ page }) => {
        await openAsGuest(page)
        await page.keyboard.press('c')
        const box = await page.locator('[data-testid="card-books"]').boundingBox()
        if (!box) throw new Error('card has no box')
        await page.mouse.click(box.x + 40, box.y + 30)
        const composer = tack(page).getByRole('dialog', { name: 'New comment' })
        await settle(composer)
        await shot(page, `20-guest-composer-empty-${size}`, scheme)
        await composer
          .getByRole('textbox', { name: 'Comment', exact: true })
          .fill('Should this say “Book swap night”?')
        await field(page).fill('Maya Lee')
        await shot(page, `21-guest-composer-${size}`, scheme)
      })

      test('reply', async ({ page }) => {
        await openAsGuest(page)
        await tack(page)
          .getByRole('button', { name: /^Comment by Ben/ })
          .click()
        const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
        await card.getByRole('textbox', { name: 'Reply' }).fill('Yes, 12 here and 16 elsewhere.')
        await field(page).fill('Maya Lee')
        await settle(card)
        await shot(page, `22-guest-reply-${size}`, scheme)
      })

      test('list', async ({ page }) => {
        await openAsGuest(page)
        await tack(page)
          .getByRole('button', { name: /^Comments, \d+ open/ })
          .click()
        const list = tack(page).getByRole('dialog', { name: 'Comments' })
        await settle(list)
        await shot(page, `23-guest-list-nameless-${size}`, scheme)
        await field(page).fill('Maya Lee')
        await list.getByRole('button', { name: 'Save' }).click()
        await expect(list.getByRole('button', { name: 'Change name' })).toBeFocused()
        await page.mouse.move(1, 1)
        await shot(page, `24-guest-list-named-${size}`, scheme)
        await list.getByRole('button', { name: 'Change name' }).click()
        await shot(page, `25-guest-list-changing-${size}`, scheme)
      })
    })
  }
}
