import type { Person } from '@tack/shared'
import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { authors, comments, events, reactions, threads } from '../db/schema'
import type { Env } from '../env'
import { newId } from '../lib/ids'
import { findUserAuthor, toPerson } from './authors'
import type { SignedInUser } from './users'

type ClaimInput = { projectId: string; deviceId: string; user: SignedInUser }

const ATTEMPTS = 3

async function unclaimedAuthorId(env: Env, projectId: string, deviceId: string) {
  const rows = await db(env)
    .select({ id: authors.id })
    .from(authors)
    .where(
      and(
        eq(authors.projectId, projectId),
        eq(authors.deviceId, deviceId),
        isNull(authors.userId),
        isNull(authors.tokenId),
      ),
    )
    .limit(1)
  return rows[0]?.id ?? null
}

async function takeOver(
  env: Env,
  projectId: string,
  authorId: string,
  user: SignedInUser,
): Promise<boolean> {
  const rows = await db(env)
    .update(authors)
    .set({
      userId: user.id,
      name: user.name,
      picture: user.picture,
      guest: user.guest,
      deviceId: null,
    })
    .where(
      and(
        eq(authors.id, authorId),
        isNull(authors.userId),
        sql`not exists (select 1 from authors a where a.user_id = ${user.id} and a.project_id = ${projectId})`,
      ),
    )
    .returning({ id: authors.id })
  return rows.length > 0
}

async function merge(env: Env, projectId: string, from: string, to: string): Promise<void> {
  const d = db(env)
  const threadIds = d
    .select({ id: threads.id })
    .from(threads)
    .where(eq(threads.projectId, projectId))
  await d.batch([
    d
      .delete(reactions)
      .where(
        and(
          eq(reactions.authorId, from),
          sql`exists (select 1 from reactions r where r.comment_id = ${reactions.commentId} and r.emoji = ${reactions.emoji} and r.author_id = ${to})`,
        ),
      ),
    d.update(reactions).set({ authorId: to }).where(eq(reactions.authorId, from)),
    d
      .update(threads)
      .set({ createdBy: to })
      .where(and(eq(threads.projectId, projectId), eq(threads.createdBy, from))),
    d
      .update(threads)
      .set({ resolvedBy: to })
      .where(and(eq(threads.projectId, projectId), eq(threads.resolvedBy, from))),
    d
      .update(comments)
      .set({ authorId: to })
      .where(and(eq(comments.authorId, from), inArray(comments.threadId, threadIds))),
    d
      .update(events)
      .set({ actorId: to })
      .where(and(eq(events.actorId, from), inArray(events.threadId, threadIds))),
    d.delete(authors).where(and(eq(authors.id, from), isNull(authors.userId))),
  ])
}

export async function claimAuthor(env: Env, input: ClaimInput): Promise<Person> {
  const { projectId, deviceId, user } = input
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const mine = await findUserAuthor(env, projectId, user.id)
    const unclaimed = await unclaimedAuthorId(env, projectId, deviceId)
    if (mine) {
      if (unclaimed) await merge(env, projectId, unclaimed, mine.id)
      return mine
    }
    if (unclaimed) {
      if (await takeOver(env, projectId, unclaimed, user)) {
        return toPerson(unclaimed, { ...user, tokenId: null, userId: user.id })
      }
      continue
    }
    await db(env)
      .insert(authors)
      .values({
        id: newId(),
        projectId,
        name: user.name,
        picture: user.picture,
        userId: user.id,
        guest: user.guest,
        createdAt: Date.now(),
      })
      .onConflictDoNothing()
  }
  const mine = await findUserAuthor(env, projectId, user.id)
  if (!mine) throw new Error('could not claim an author')
  return mine
}
