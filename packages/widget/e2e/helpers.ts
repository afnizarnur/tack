import { randomUUID } from 'node:crypto'
import type { APIRequestContext, Browser, BrowserContextOptions, Page } from '@playwright/test'

export const FIXTURES = 'http://localhost:4173'
export const API = 'http://localhost:8787'

export type Project = { key: string; reviewCode: string }

export type OpenOptions = {
  project?: Project
  shortcut?: 'off'
  loaders?: 2
}

export async function newProject(request: APIRequestContext): Promise<Project> {
  const res = await request.get(`${FIXTURES}/__project`)
  if (!res.ok()) throw new Error(`no e2e project: ${await res.text()}`)
  return (await res.json()) as Project
}

export function fixtureUrl(fixture: string, project: Project | null, options: OpenOptions = {}) {
  const url = new URL(`${FIXTURES}/${fixture}`)
  if (project) url.searchParams.set('stet-key', project.key)
  if (options.shortcut) url.searchParams.set('stet-shortcut', options.shortcut)
  if (options.loaders) url.searchParams.set('stet-loaders', String(options.loaders))
  if (project) url.searchParams.set('review', project.reviewCode)
  return url.toString()
}

export async function openWithReview(
  page: Page,
  fixture: string,
  options: OpenOptions = {},
): Promise<Project> {
  const project = options.project ?? (await newProject(page.request))
  await page.goto(fixtureUrl(fixture, project, options))
  return project
}

export async function openAsSecondPerson(
  browser: Browser,
  project: Project,
  fixture: string,
  contextOptions: BrowserContextOptions = {},
) {
  const context = await browser.newContext(contextOptions)
  const page = await context.newPage()
  await openWithReview(page, fixture, { project })
  return { context, page }
}

export function apiClient(request: APIRequestContext, project: Project, deviceId = randomUUID()) {
  const headers = {
    'X-Stet-Key': project.key,
    'X-Stet-Review': project.reviewCode,
    'X-Stet-Device': deviceId,
    Origin: FIXTURES,
  }
  return {
    get: (path: string) => request.get(`${API}/v1${path}`, { headers }),
    post: (path: string, data: unknown) => request.post(`${API}/v1${path}`, { headers, data }),
    put: (path: string, data: unknown) => request.put(`${API}/v1${path}`, { headers, data }),
    patch: (path: string, data: unknown) => request.patch(`${API}/v1${path}`, { headers, data }),
    delete: (path: string) => request.delete(`${API}/v1${path}`, { headers }),
  }
}

export function stet(page: Page) {
  return page.locator('stet-root')
}

export function commentButton(page: Page) {
  return stet(page).getByRole('button', { name: 'Comment', exact: true })
}
