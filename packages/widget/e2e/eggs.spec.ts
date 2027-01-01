import { expect, type Page, test } from '@playwright/test'
import { API, tack } from './helpers'

const HOME = `${API}/`
const type = (page: Page, word: string) => page.keyboard.type(word, { delay: 20 })

test('the sample order cannot be paid, and goes back to what it was', async ({ page }) => {
  await page.goto(HOME)
  const pay = page.locator('.pay')
  await pay.click()
  await expect(pay).toHaveText('It is only a sample')
  await expect(pay).toHaveText('Pay €23', { timeout: 5000 })
  await expect(page.locator('.total')).toContainText('€23')
})

test('words typed on the page do something, then leave nothing behind', async ({ page }) => {
  await page.goto(HOME)
  await type(page, 'pin')
  await expect(page.locator('.egg-pin').first()).toBeVisible()
  await expect(page.locator('.egg-stage')).toHaveCount(0, { timeout: 8000 })
  await type(page, 'meow')
  await expect(page.locator('.egg-cat p')).toHaveClass('on')
})

test('the same words in a comment are only text', async ({ page }) => {
  await page.goto(HOME)
  await page.getByRole('button', { name: 'Leave a comment' }).click()
  const box = await page.locator('.lede').boundingBox()
  if (!box) throw new Error('no lede')
  await page.mouse.click(box.x + 60, box.y + 12)
  await type(page, 'pin meow')
  await expect(tack(page).getByRole('textbox').first()).toHaveValue('pin meow')
  await expect(page.locator('.egg-stage')).toHaveCount(0)
})

test('five quick presses pull the big pin out, and it comes back', async ({
  page,
  browserName,
}) => {
  test.skip(!!process.env.CI && browserName === 'webkit', 'too few frames per second there')
  await page.goto(HOME)
  const pin = page.getByRole('button', { name: 'Change the pin’s colour' })
  const sheet = page.locator('.proto')
  const straight = () => sheet.evaluate((el) => getComputedStyle(el).rotate)
  await page.waitForTimeout(1000)
  await pin.click({ clickCount: 5, delay: 10 })
  await expect.poll(straight).not.toMatch(/^(none|0deg)$/)
  await expect(page.getByRole('radio')).toHaveCount(0)
  await expect.poll(straight, { timeout: 8000 }).toMatch(/^(none|0deg)$/)
})

test('a double click on the big pin picks no colour', async ({ page, browserName }) => {
  test.skip(!!process.env.CI && browserName === 'webkit', 'too few frames per second there')
  await page.goto(HOME)
  await page.waitForTimeout(1000)
  await page.getByRole('button', { name: 'Change the pin’s colour' }).dblclick()
  await page.waitForTimeout(400)
  await expect(page.locator('html')).toHaveAttribute('data-pin', 'red')
  await expect(page.getByRole('radio')).toHaveCount(0)
})

test('with reduced motion the big pin stays where it is', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(HOME)
  await page
    .getByRole('button', { name: 'Change the pin’s colour' })
    .click({ clickCount: 5, delay: 10 })
  await page.waitForTimeout(500)
  await expect(page.locator('.proto')).toHaveCSS('rotate', 'none')
})

test('a press on a small pin makes its note swing while the pin stays, and it comes to rest', async ({
  page,
}) => {
  await page.goto(HOME)
  const note = page.locator('.paper').nth(1)
  const pin = note.locator('.pin-logo')
  const swing = () => note.evaluate((el) => el.style.getPropertyValue('--swing'))
  await pin.scrollIntoViewIfNeeded()
  await page.waitForTimeout(1200)
  const turned = () =>
    note.evaluate((el) => {
      const angle = (part: Element) => Number.parseFloat(getComputedStyle(part).rotate)
      return angle(el) + angle(el.querySelector('.pin-logo') as Element)
    })
  const still = await turned()
  await pin.click()
  await expect.poll(swing).not.toBe('')
  expect(Math.abs((await turned()) - still)).toBeLessThan(0.1)
  // GitHub's WebKit draws few frames per second, so the note takes longer to come to rest there.
  await expect.poll(swing, { timeout: 20_000 }).toBe('')
})

test('with reduced motion a note does not swing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(HOME)
  const note = page.locator('.paper').nth(1)
  await note.locator('.pin-logo').click()
  await page.waitForTimeout(200)
  expect(await note.evaluate((el) => el.style.getPropertyValue('--swing'))).toBe('')
})
