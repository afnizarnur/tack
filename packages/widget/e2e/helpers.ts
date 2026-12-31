import { createHash, randomUUID } from 'node:crypto'
import type { APIRequestContext, Browser, BrowserContextOptions, Page } from '@playwright/test'

export const FIXTURES = 'http://localhost:4173'
export const API = 'http://localhost:8787'
/** Lets people comment by typing a name. */
export const GUESTS_API = 'http://localhost:8788'

/** Admin links that packages/api/scripts/seed-local.ts puts in the database. */
export const adminCode = (index: number) => String(index).padStart(48, '0')

export type Project = { key: string; reviewCode: string }

export type Reviewer = { email: string; name: string; picture?: string }

export const reviewer = (name = 'Rodrigo'): Reviewer => ({
  email: `${name.split(' ')[0].toLowerCase().replace(/\W/g, '')}.${randomUUID().slice(0, 8)}@example.com`,
  name,
})

export const OWNER: Reviewer = { email: 'owner@example.com', name: 'Owner' }

export type ThemeAttrs = Partial<
  Record<'theme' | 'mode' | 'pin' | 'avatar' | 'sidebar' | 'rows' | 'accent', string>
>

export type OpenOptions = {
  as?: Reviewer | null
  project?: Project
  shortcut?: 'off'
  loaders?: 2
  attrs?: ThemeAttrs
  api?: 'guests'
}

export async function newProject(request: APIRequestContext): Promise<Project> {
  const res = await request.get(`${FIXTURES}/__project`)
  if (!res.ok()) throw new Error(`no e2e project: ${await res.text()}`)
  return (await res.json()) as Project
}

export function fixtureUrl(fixture: string, project: Project | null, options: OpenOptions = {}) {
  const url = new URL(`${FIXTURES}/${fixture}`)
  if (project) url.searchParams.set('tack-key', project.key)
  if (options.shortcut) url.searchParams.set('tack-shortcut', options.shortcut)
  if (options.loaders) url.searchParams.set('tack-loaders', String(options.loaders))
  if (options.api) url.searchParams.set('tack-api', options.api)
  for (const [name, value] of Object.entries(options.attrs ?? {}))
    url.searchParams.set(`tack-${name}`, value)
  if (project) url.searchParams.set('review', project.reviewCode)
  return url.toString()
}

export async function openWithReview(
  page: Page,
  fixture: string,
  options: OpenOptions = {},
): Promise<Project> {
  const project = options.project ?? (await newProject(page.request))
  const who = options.as === undefined && !options.api ? reviewer() : options.as
  await signInPage(page, project, who ?? null)
  await page.goto(fixtureUrl(fixture, project, options))
  return project
}

export async function openAsSecondPerson(
  browser: Browser,
  project: Project,
  fixture: string,
  who: Reviewer | null = reviewer('Ben'),
  contextOptions: BrowserContextOptions = {},
) {
  const context = await browser.newContext(contextOptions)
  const page = await context.newPage()
  await openWithReview(page, fixture, { project, as: who })
  return { context, page }
}

async function startSession(
  request: APIRequestContext,
  project: Project,
  who: Reviewer,
): Promise<string> {
  const secret = randomUUID()
  const start = new URL(`${API}/auth/google/start`)
  start.search = new URLSearchParams({
    key: project.key,
    origin: FIXTURES,
    challenge: createHash('sha256').update(secret).digest('base64url'),
  }).toString()
  const toGoogle = await request.get(start.toString(), { maxRedirects: 0 })
  const google = new URL(toGoogle.headers().location)
  google.pathname = '/auth/approve'
  for (const [key, value] of Object.entries(who)) google.searchParams.set(key, value)
  const html = await (await request.get(google.toString())).text()
  const json = /id="tack-result">(.*?)<\/script>/s.exec(html)?.[1]
  if (!json) throw new Error(`sign-in failed: ${html}`)
  const res = await request.post(`${API}/v1/session`, {
    headers: baseHeaders(project),
    data: { code: JSON.parse(json).message.code, secret },
  })
  if (!res.ok()) throw new Error(`no session: ${await res.text()}`)
  return (await res.json()).sessionKey as string
}

const baseHeaders = (project: Project) => ({
  'X-Tack-Key': project.key,
  'X-Tack-Review': project.reviewCode,
  'X-Tack-Device': randomUUID(),
  Origin: FIXTURES,
})

const sessions = new Map<string, Promise<string>>()

export function sessionFor(request: APIRequestContext, project: Project, who: Reviewer) {
  const id = `${project.key} ${who.email}`
  const known = sessions.get(id)
  if (known) return known
  const started = startSession(request, project, who)
  sessions.set(id, started)
  return started
}

export async function signInPage(page: Page, project: Project, who: Reviewer | null) {
  if (!who) return
  const session = await sessionFor(page.request, project, who)
  await page.addInitScript(
    ({ name, session }) => {
      if (sessionStorage.getItem('e2e:signed-in')) return
      sessionStorage.setItem('e2e:signed-in', '1')
      localStorage.setItem(name, session)
    },
    { name: `tack:session:${project.key}`, session },
  )
}

/** Makes a guest with this name, for comments that are there before the page opens. */
export async function guestClient(request: APIRequestContext, project: Project, name: string) {
  const headers = baseHeaders(project)
  const res = await request.post(`${GUESTS_API}/v1/guest`, { headers, data: { name } })
  if (!res.ok()) throw new Error(`no guest: ${await res.text()}`)
  const { sessionKey } = (await res.json()) as { sessionKey: string }
  return {
    post: (path: string, data: unknown) =>
      request.post(`${GUESTS_API}/v1${path}`, {
        headers: { ...headers, 'X-Tack-Session-Key': sessionKey },
        data,
      }),
  }
}

export function apiClient(
  request: APIRequestContext,
  project: Project,
  who: Reviewer = reviewer('E2E'),
) {
  const send = async (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    data?: unknown,
  ) => {
    const session = await sessionFor(request, project, who)
    const headers = { ...baseHeaders(project), 'X-Tack-Session-Key': session }
    return request[method](`${API}/v1${path}`, { headers, data })
  }
  return {
    get: (path: string) => send('get', path),
    post: (path: string, data: unknown) => send('post', path, data),
    put: (path: string, data: unknown) => send('put', path, data),
    patch: (path: string, data: unknown) => send('patch', path, data),
    delete: (path: string) => send('delete', path),
  }
}

export function tack(page: Page) {
  return page.locator('tack-root')
}

export function commentButton(page: Page) {
  return tack(page).getByRole('button', { name: 'Comment', exact: true })
}
