import type { Page } from '@playwright/test'

export const PROJECT_KEY = 'pk_e2e_000000000000000000000'
export const REVIEW_CODE = 'e2e-review-code1'

export async function openWithReview(page: Page, fixture: string) {
  const url = new URL(`http://localhost:4173/${fixture}`)
  url.searchParams.set('review', REVIEW_CODE)
  await page.goto(url.toString())
}

export function stet(page: Page) {
  return page.locator('stet-root')
}

export function commentButton(page: Page) {
  return stet(page).getByRole('button', { name: 'Comment', exact: true })
}
