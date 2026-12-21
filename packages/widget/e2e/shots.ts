import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { commentButton, openWithReview, stet } from './helpers'

const dir = process.env.STET_SHOTS_DIR ?? join(import.meta.dirname, '..', 'test-results', 'shots')

async function hoverCard(page: Page) {
  await page.keyboard.press('c')
  const box = await page.locator('[data-testid="card-garden"]').boundingBox()
  if (!box) throw new Error('card has no box')
  await page.mouse.move(box.x + 6, box.y + box.height - 6)
  await expect(stet(page).locator('.label')).toBeVisible()
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme, viewport: { width: 1280, height: 800 } })

    test(`pill and comment mode, ${scheme}`, async ({ page }) => {
      await openWithReview(page, 'basic.html')
      await expect(commentButton(page)).toBeVisible()
      const [pill, hover] = scheme === 'light' ? ['01', '02'] : ['03', '04']
      await page.screenshot({
        animations: 'disabled',
        path: join(dir, `${pill}-pill-${scheme}.png`),
      })
      await hoverCard(page)
      await page.screenshot({
        animations: 'disabled',
        path: join(dir, `${hover}-comment-mode-hover-${scheme}.png`),
      })
    })
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('pill on a phone', async ({ page }) => {
    await openWithReview(page, 'basic.html')
    await expect(commentButton(page)).toBeVisible()
    await page.screenshot({ animations: 'disabled', path: join(dir, '05-pill-phone.png') })
  })
})
