import { env, exports } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { db } from '../src/db/client'
import { authors, projects } from '../src/db/schema'
import { newId, newKey, newReviewCode } from '../src/lib/ids'

export async function seedProject(
  overrides: { name?: string; allowedOrigins?: string[] } = {},
): Promise<{ id: string; key: string; reviewCode: string }> {
  const row = {
    id: newId(),
    workspaceId: 'default',
    name: overrides.name ?? 'Test project',
    key: newKey(),
    reviewCode: newReviewCode(),
    allowedOrigins: overrides.allowedOrigins ?? [],
    createdAt: Date.now(),
  }
  await db(env).insert(projects).values(row)
  return { id: row.id, key: row.key, reviewCode: row.reviewCode }
}

export function call(path: string, init?: RequestInit): Promise<Response> {
  return exports.default.fetch(new Request(`http://tack.test${path}`, init))
}

export type TestProject = { id: string; key: string; reviewCode: string }

export function headersFor(
  p: TestProject,
  opts: { device?: string; ip?: string; origin?: string } = {},
): Record<string, string> {
  return {
    'X-Tack-Key': p.key,
    'X-Tack-Review': p.reviewCode,
    'X-Tack-Device': opts.device ?? crypto.randomUUID(),
    Origin: opts.origin ?? 'https://proto.pages.dev',
    'CF-Connecting-IP': opts.ip ?? crypto.randomUUID(),
    'Content-Type': 'application/json',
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
    authorName: 'Rodrigo',
    ...overrides,
  }
}

export async function countAuthors(projectId: string): Promise<number> {
  const rows = await db(env).select().from(authors).where(eq(authors.projectId, projectId))
  return rows.length
}
