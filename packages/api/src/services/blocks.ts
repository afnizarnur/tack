import { and, asc, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { authors, blocks, users } from '../db/schema'
import type { Env } from '../env'
import { invalidInput, notFound } from '../lib/errors'
import type { ProjectRow } from './projects'
import { isOwner } from './users'

async function accountOf(env: Env, projectId: string, authorId: string) {
  const rows = await db(env)
    .select({ userId: users.id, name: users.name, email: users.email })
    .from(authors)
    .innerJoin(users, eq(users.id, authors.userId))
    .where(and(eq(authors.id, authorId), eq(authors.projectId, projectId)))
    .limit(1)
  return rows[0] ?? null
}

export async function getPerson(env: Env, project: ProjectRow, authorId: string) {
  const account = await accountOf(env, project.id, authorId)
  if (!account) throw notFound()
  // A guest has none.
  return { id: authorId, name: account.name, email: account.email || null }
}

export async function listBlocked(env: Env, project: ProjectRow) {
  return db(env)
    .select({ userId: users.id, name: users.name, picture: users.picture, email: users.email })
    .from(blocks)
    .innerJoin(users, eq(users.id, blocks.userId))
    .where(eq(blocks.workspaceId, project.workspaceId))
    .orderBy(asc(blocks.createdAt))
}

export async function blockAuthor(
  env: Env,
  project: ProjectRow,
  authorId: string,
  blockedBy: string,
): Promise<void> {
  const { workspaceId } = project
  const account = await accountOf(env, project.id, authorId)
  if (!account || (await isOwner(env, workspaceId, account.userId))) throw invalidInput()
  await db(env)
    .insert(blocks)
    .values({ workspaceId, userId: account.userId, blockedBy, createdAt: Date.now() })
    .onConflictDoNothing()
}

export async function unblock(env: Env, project: ProjectRow, userId: string): Promise<void> {
  await db(env)
    .delete(blocks)
    .where(and(eq(blocks.workspaceId, project.workspaceId), eq(blocks.userId, userId)))
}
