import { and, eq, isNotNull } from 'drizzle-orm'
import { db } from '../db/client'
import { workspaces } from '../db/schema'
import type { Env } from '../env'

export const HOST_WORKSPACE = 'default'

export async function isPaused(env: Env, workspaceId: string): Promise<boolean> {
  if (workspaceId === HOST_WORKSPACE) return false
  const rows = await db(env)
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), isNotNull(workspaces.pausedAt)))
    .limit(1)
  return rows.length > 0
}
