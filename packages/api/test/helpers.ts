import { env, exports } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { db } from '../src/db/client'
import { authors, members, projects } from '../src/db/schema'
import { newId, newKey, newReviewCode } from '../src/lib/ids'
import { claimAuthor } from '../src/services/claim'
import { createSession } from '../src/services/sessions'
import { signInUser } from '../src/services/users'

export async function seedProject(
  overrides: { name?: string; allowedOrigins?: string[]; workspaceId?: string } = {},
): Promise<{ id: string; key: string; reviewCode: string }> {
  const row = {
    id: newId(),
    workspaceId: overrides.workspaceId ?? 'default',
    name: overrides.name ?? 'Test project',
    key: newKey(),
    reviewCode: newReviewCode(),
    allowedOrigins: overrides.allowedOrigins ?? [],
    createdAt: Date.now(),
  }
  await db(env).insert(projects).values(row)
  return { id: row.id, key: row.key, reviewCode: row.reviewCode }
}

export function call(
  path: string,
  init?: RequestInit,
  base = 'http://tack.test',
): Promise<Response> {
  return exports.default.fetch(new Request(`${base}${path}`, init))
}

export type TestProject = { id: string; key: string; reviewCode: string }

export function headersFor(
  p: TestProject,
  opts: { device?: string; ip?: string; origin?: string; session?: string } = {},
): Record<string, string> {
  return {
    'X-Tack-Key': p.key,
    'X-Tack-Review': p.reviewCode,
    'X-Tack-Device': opts.device ?? crypto.randomUUID(),
    Origin: opts.origin ?? 'https://proto.pages.dev',
    'CF-Connecting-IP': opts.ip ?? crypto.randomUUID(),
    'Content-Type': 'application/json',
    ...(opts.session ? { 'X-Tack-Session-Key': opts.session } : {}),
  }
}

export function validInput(overrides: Record<string, unknown> = {}) {
  return {
    pageUrl: 'https://proto.pages.dev/home',
    anchor: { selector: 'main > h1', text: 'Welcome', offsetX: 10, offsetY: 20 },
    element: { text: 'Welcome', values: {}, markup: '<h1>Welcome</h1>' },
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    userAgent: 'vitest',
    body: 'Needs work',
    ...overrides,
  }
}

export async function countAuthors(projectId: string): Promise<number> {
  const rows = await db(env).select().from(authors).where(eq(authors.projectId, projectId))
  return rows.length
}

export async function signIn(
  p: TestProject,
  opts: {
    email?: string
    name?: string
    origin?: string
    device?: string
    owner?: boolean
  } = {},
): Promise<{ headers: Record<string, string>; userId: string; authorId: string }> {
  const email = opts.email ?? `${crypto.randomUUID()}@example.com`
  const origin = opts.origin ?? 'https://proto.pages.dev'
  const device = opts.device ?? crypto.randomUUID()
  const user = await signInUser(env, {
    subject: `sub-${email}`,
    email,
    name: opts.name ?? 'Rodrigo',
    picture: null,
  })
  if (opts.owner) {
    await db(env)
      .insert(members)
      .values({ workspaceId: 'default', userId: user.id, role: 'owner', createdAt: 0 })
      .onConflictDoNothing()
  }
  const author = await claimAuthor(env, { projectId: p.id, deviceId: device, user })
  const session = await createSession(env, { userId: user.id, projectId: p.id, origin })
  return {
    headers: headersFor(p, { device, origin, session }),
    userId: user.id,
    authorId: author.id,
  }
}

/** Goes through the route, so the Tack has to be in guests mode. */
export async function joinAsGuest(
  p: TestProject,
  opts: { name?: string; origin?: string; device?: string } = {},
): Promise<{ headers: Record<string, string>; authorId: string }> {
  const { name = 'Maya', ...from } = opts
  const device = from.device ?? crypto.randomUUID()
  const res = await call('/v1/guest', {
    method: 'POST',
    headers: headersFor(p, { ...from, device }),
    body: JSON.stringify({ name }),
  })
  if (res.status !== 200) throw new Error(`could not join: ${res.status} ${await res.text()}`)
  const { sessionKey, me } = await res.json<{ sessionKey: string; me: { id: string } }>()
  return { headers: headersFor(p, { ...from, device, session: sessionKey }), authorId: me.id }
}

export type ToolAnswer = { isError?: boolean; content: { text: string }[] }

export async function rpc(token: string, method: string, params: unknown = {}) {
  const res = await call('/mcp', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'CF-Connecting-IP': crypto.randomUUID(),
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const text = await res.text()
  const data = text.split('\n').find((line) => line.startsWith('data:'))
  return { status: res.status, result: JSON.parse(data?.slice(5) ?? text).result }
}

export async function runTool(
  token: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolAnswer> {
  return (await rpc(token, 'tools/call', { name, arguments: args })).result
}

export const answerOf = (answer: ToolAnswer) => JSON.parse(answer.content[0].text)
