import { expect, type Page, test } from '@playwright/test'
import { apiClient, commentButton, newProject, openWithReview, reviewer, tack } from './helpers'
import { people, seeder } from './seed'

const GARDEN = '[data-testid="card-garden"]'
const BOOKS = '[data-testid="card-books"]'

const card = (page: Page) => tack(page).getByRole('dialog', { name: 'Comment thread' })
const pinBy = (page: Page, name: string) =>
  tack(page).getByRole('button', { name: `Comment by ${name}` })

// Every animation the widget starts, by keyframe name and class of what moved.
async function watch(page: Page) {
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { __moves: string[] }).__moves = seen
    document.querySelector('tack-root')?.shadowRoot?.addEventListener(
      'animationstart',
      (event) => {
        const target = event.target as Element
        const part = target.closest('.leaving') ? 'leaving ' : ''
        seen.push(`${(event as AnimationEvent).animationName} ${part}${target.className}`)
      },
      true,
    )
  })
}

const moves = (page: Page) =>
  page.evaluate(() => (window as unknown as { __moves: string[] }).__moves.join('\n'))

async function setUp(page: Page, attrs = {}) {
  const project = await newProject(page.request)
  const who = people()
  const seed = seeder(page.request, project)
  const thread = await seed.thread(who.nico, GARDEN, 'Garden kit', 'Padding feels tight.')
  await openWithReview(page, 'basic.html', { project, as: who.rodrigo, attrs })
  await expect(pinBy(page, 'Nico')).toBeVisible()
  await settle(page)
  return { project, who, seed, thread }
}

const settle = (page: Page) =>
  tack(page).evaluate(async (host) => {
    // A part that leaves the page takes its animation along, unfinished.
    await Promise.allSettled(host.shadowRoot?.getAnimations().map((a) => a.finished) ?? [])
  })

const refresh = (page: Page) =>
  page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
  )

test('a card goes back into its pin, and the copy is removed', async ({ page }) => {
  await setUp(page)
  await pinBy(page, 'Nico').click()
  await expect(card(page).locator('article.comment')).toHaveCount(1)
  await watch(page)
  await card(page).getByRole('button', { name: 'Close' }).click()
  await expect(card(page)).toHaveCount(0)
  await expect.poll(() => moves(page)).toContain('tack-out leaving card thread leaving')
  await expect(tack(page).locator('.leaving')).toHaveCount(0)
})

test('the keyboard opens and closes a card without movement', async ({ page }) => {
  await setUp(page)
  await watch(page)
  await pinBy(page, 'Nico').focus()
  await page.keyboard.press('Enter')
  await expect(card(page).locator('article.comment')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  expect(await moves(page)).not.toMatch(/tack-(in|out)/)
})

test('resolving sends the card back and shrinks the pin away, with no tick', async ({ page }) => {
  await setUp(page)
  await pinBy(page, 'Nico').click()
  await expect(card(page).locator('article.comment')).toHaveCount(1)
  await watch(page)
  await card(page).getByRole('button', { name: 'Resolve' }).click()
  await expect(pinBy(page, 'Nico')).toHaveCount(0)
  await expect.poll(() => moves(page)).toContain('tack-gone leaving bubble')
  expect(await moves(page)).toContain('tack-out leaving card')
  await expect(tack(page).locator('.badge')).toHaveCount(0)
  await expect(tack(page).locator('.leaving')).toHaveCount(0)
})

test('a pin from someone else lands, your own stays put after posting', async ({ page }) => {
  const { who, seed } = await setUp(page)
  await watch(page)
  await seed.thread(who.maya, BOOKS, 'Book swap', 'Needs a date.')
  await refresh(page)
  await expect(pinBy(page, 'Maya Lee')).toBeVisible()
  await expect.poll(() => moves(page)).toMatch(/tack-stab .*bubble|tack-stab bubble/)
  await settle(page)
  await page.evaluate(() => window.dispatchEvent(new Event('scroll')))
  await refresh(page)
  await page.waitForTimeout(200)
  expect(await moves(page)).not.toContain('tack-pop')

  await commentButton(page).click()
  const box = await page.locator('[data-testid="card-coffee"]').boundingBox()
  if (!box) throw new Error('no card')
  await page.mouse.click(box.x + 200, box.y + 60)
  const composer = tack(page).getByRole('dialog', { name: 'New comment' })
  await composer.getByRole('textbox').fill('Swap these?')
  await expect.poll(() => moves(page)).toMatch(/tack-press .*bubble|tack-press bubble/)
  await settle(page)
  await watch(page)
  await composer.getByRole('button', { name: 'Post' }).click()
  await expect(pinBy(page, 'Rodrigo N')).toBeVisible()
  await expect(composer).toHaveCount(0)
  expect(await moves(page)).not.toMatch(/tack-(land|stab|pop)/)
})

test('a new reply slides in, and pings a pin that is not open once', async ({ page }) => {
  const { who, seed, thread } = await setUp(page)
  await pinBy(page, 'Nico').click()
  await expect(card(page).locator('article.comment')).toHaveCount(1)
  await watch(page)
  await seed.reply(who.maya, thread.id, 'Agreed.')
  await refresh(page)
  await expect(card(page).locator('article.comment')).toHaveCount(2)
  await expect.poll(() => moves(page)).toContain('tack-reply comment arrived')
  expect(await moves(page)).not.toContain('tack-ping')

  await card(page).getByRole('button', { name: 'Close' }).click()
  await watch(page)
  await seed.reply(who.nico, thread.id, 'Changed it.')
  await refresh(page)
  await expect.poll(() => moves(page)).toContain('tack-ping ping')
  await expect(tack(page).locator('.ping')).toHaveCount(0)
  await refresh(page)
  await page.waitForTimeout(300)
  expect((await moves(page)).match(/tack-ping/g)).toHaveLength(1)
})

test('a reaction pops and its count rolls only when it goes up', async ({ page }) => {
  const { who, seed, thread, project } = await setUp(page)
  await seed.react(who.maya, thread.comments[0].id, '👍')
  await refresh(page)
  await pinBy(page, 'Nico').click()
  const chip = card(page).getByRole('button', { name: /^👍/ })
  await expect(chip).toBeVisible()
  await watch(page)
  await chip.click()
  await expect(chip).toContainText('2')
  await expect.poll(() => moves(page)).toMatch(/tack-react glyph popped[\s\S]*tack-roll rolled/)
  await watch(page)
  await chip.click()
  await expect(chip).toContainText('1')
  expect(await moves(page)).not.toMatch(/tack-(react|roll)/)
  expect(
    (await apiClient(page.request, project, reviewer()).get(`/threads/${thread.id}`)).ok(),
  ).toBe(true)
})

test('reduced motion only fades', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const theme of ['ink', 'console', 'arcade']) {
    await setUp(page, { theme })
    const left = await tack(page).evaluate((host) => {
      const style = getComputedStyle(host)
      const read = (name: string) => style.getPropertyValue(`--tack-${name}`).trim()
      const scales = [
        'enter-scale',
        'land-scale',
        'react-scale',
        'ping-scale',
        'gone-scale',
        'gone-puff',
      ]
      const shifts = ['list-shift', 'land-shift', 'react-shift', 'reply-shift', 'sheet-shift']
      return [
        ...scales.filter((name) => read(name) !== '1'),
        ...shifts.filter((name) => Number.parseFloat(read(name)) !== 0),
      ]
    })
    expect(left, theme).toEqual([])
  }
})

test('closing a card does not replay the reply or reaction inside it', async ({ page }) => {
  await setUp(page)
  await pinBy(page, 'Nico').click()
  await expect(card(page).locator('article.comment')).toHaveCount(1)
  await card(page).getByRole('textbox', { name: 'Reply' }).fill('Fixed.')
  await card(page).getByRole('button', { name: 'Send' }).click()
  await expect(card(page).locator('article.comment')).toHaveCount(2)
  await settle(page)
  await watch(page)
  const close = card(page).getByRole('button', { name: 'Close' })
  await close.hover()
  await page.waitForTimeout(700)
  await close.click()
  await expect.poll(() => moves(page)).toContain('tack-out leaving card')
  expect(await moves(page)).not.toContain('tack-reply')
})

test('a reply on your own new pin rings it without making it pop', async ({ page }) => {
  const { who, seed } = await setUp(page)
  const mine = await seed.thread(who.rodrigo, BOOKS, 'Book swap', 'Needs a date.')
  await refresh(page)
  await expect(pinBy(page, 'Rodrigo N')).toBeVisible()
  await settle(page)
  await watch(page)
  await seed.reply(who.nico, mine.id, 'Added one.')
  await refresh(page)
  await expect.poll(() => moves(page)).toContain('tack-ping')
  expect(await moves(page)).not.toMatch(/tack-(pop|land|stab)/)
})

test('an open card is in its final place as soon as the list closes', async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 800 })
  await setUp(page)
  const comments = tack(page).locator('[data-launcher="comments"]')
  await comments.click()
  await pinBy(page, 'Nico').click()
  await expect(card(page).locator('article.comment')).toHaveCount(1)
  await settle(page)
  await comments.click()
  await expect(tack(page).getByRole('dialog', { name: 'Comments', exact: true })).toHaveCount(0)
  const left = () => card(page).evaluate((el) => (el as HTMLElement).style.left)
  const first = await left()
  await settle(page)
  await refresh(page)
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.waitForTimeout(200)
  expect(first).toBe(await left())
})
