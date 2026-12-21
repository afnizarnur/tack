import { env, exports } from 'cloudflare:workers'
import { db } from '../src/db/client'
import { projects } from '../src/db/schema'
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
  return exports.default.fetch(new Request(`http://stet.test${path}`, init))
}
