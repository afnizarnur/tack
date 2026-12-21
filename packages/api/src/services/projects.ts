import { eq } from 'drizzle-orm'
import { db } from '../db/client'
import { projects } from '../db/schema'
import type { Env } from '../env'

export type ProjectRow = typeof projects.$inferSelect

export async function getProjectByKey(env: Env, key: string): Promise<ProjectRow | null> {
  const rows = await db(env).select().from(projects).where(eq(projects.key, key)).limit(1)
  return rows[0] ?? null
}
