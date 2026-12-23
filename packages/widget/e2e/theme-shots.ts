import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { THEMES } from '../src/theme'
import { commentButton, tack } from './helpers'
import { DESKTOP, listProject, openList, openThread, SCHEMES, settle, viewAs } from './seed'

const dir =
  process.env.TACK_SHOTS_DIR ?? join(import.meta.dirname, '..', 'test-results', 'theme-shots')

const shot = (page: Page, name: string) =>
  page.screenshot({ animations: 'disabled', path: join(dir, `${name}.png`) })

for (const theme of Object.keys(THEMES)) {
  for (const scheme of SCHEMES) {
    const attrs = { theme }
    test.describe(`${theme}, ${scheme} page`, () => {
      test.use({ viewport: DESKTOP })

      test(`${theme} thread and sidebar, ${scheme}`, async ({ page }) => {
        const list = await openList(page, scheme, await listProject(page.request), attrs)
        await list.getByRole('button', { name: /^Nico, .*card padding/ }).click()
        const card = tack(page).getByRole('dialog', { name: 'Comment thread' })
        await expect(card.locator('article.comment')).toHaveCount(3)
        await settle(card)
        await page.mouse.move(1, 1)
        await shot(page, `${theme}-${scheme}-1-list`)
      })

      test(`${theme} composer, ${scheme}`, async ({ page }) => {
        const setup = await listProject(page.request)
        await viewAs(page, scheme, setup.who.rodrigo, setup.project, attrs)
        await commentButton(page).click()
        const box = await page.locator('[data-testid="card-books"]').boundingBox()
        if (!box) throw new Error('no card')
        await page.mouse.click(box.x + 60, box.y + 40)
        const composer = tack(page).getByRole('dialog', { name: 'New comment' })
        await composer.getByRole('textbox').fill('Could this card say when the next swap is?')
        await settle(composer)
        await shot(page, `${theme}-${scheme}-2-composer`)
      })

      test(`${theme} menu and reactions, ${scheme}`, async ({ page }) => {
        const card = await openThread(page, scheme, attrs)
        const last = card.locator('article.comment').nth(2)
        await last.hover()
        await last.getByRole('button', { name: 'Add reaction' }).click()
        await card.getByRole('button', { name: 'More' }).click()
        await expect(card.locator('.menu')).toBeVisible()
        await shot(page, `${theme}-${scheme}-3-menu`)
      })
    })

    test.describe(`${theme}, ${scheme} phone`, () => {
      test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

      test(`${theme} phone, ${scheme}`, async ({ page }) => {
        const card = await openThread(page, scheme, attrs)
        await settle(card)
        await shot(page, `${theme}-${scheme}-4-phone`)
      })
    })
  }
}
