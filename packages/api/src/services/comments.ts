import type { Comment } from '@tack/shared'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { comments, events, threads } from '../db/schema'
import type { Env } from '../env'
import { notFound, notYours } from '../lib/errors'
import { newId } from '../lib/ids'
import { type Actor, type AuthorRef, ensureAuthor, findDeviceAuthor } from './authors'
import type { ProjectRow } from './projects'
import { loadCommentReactions } from './reactions'

export async function resolveActorAuthor(
  env: Env,
  project: ProjectRow,
  actor: Actor,
): Promise<AuthorRef> {
  if (actor.kind === 'token') return ensureAuthor(env, project.id, actor)
  const author = await findDeviceAuthor(env, project.id, actor.deviceId)
  if (!author) throw notYours()
  return author
}

export async function liveComment(env: Env, projectId: string, commentId: string) {
  const rows = await db(env)
    .select({ c: comments })
    .from(comments)
    .innerJoin(threads, eq(threads.id, comments.threadId))
    .where(
      and(
        eq(comments.id, commentId),
        eq(threads.projectId, projectId),
        isNull(threads.deletedAt),
        isNull(comments.deletedAt),
      ),
    )
    .limit(1)
  if (!rows[0]) throw notFound()
  return rows[0].c
}

export function toComment(
  c: typeof comments.$inferSelect,
  author: AuthorRef,
  viewerId: string,
  reactions: Comment['reactions'] = [],
): Comment {
  return {
    id: c.id,
    threadId: c.threadId,
    author,
    body: c.body,
    createdAt: c.createdAt,
    editedAt: c.editedAt,
    mine: c.authorId === viewerId,
    reactions,
  }
}

export async function addComment(
  env: Env,
  project: ProjectRow,
  actor: Actor,
  threadId: string,
  body: string,
): Promise<Comment> {
  const d = db(env)
  const found = await d
    .select({ id: threads.id })
    .from(threads)
    .where(
      and(eq(threads.id, threadId), eq(threads.projectId, project.id), isNull(threads.deletedAt)),
    )
    .limit(1)
  if (!found[0]) throw notFound()

  const author = await ensureAuthor(env, project.id, actor)
  const now = Date.now()
  const row = {
    id: newId(),
    threadId,
    authorId: author.id,
    body,
    createdAt: now,
    editedAt: null,
    deletedAt: null,
  }
  await d.batch([
    d.insert(comments).values(row),
    d.insert(events).values({
      id: newId(),
      threadId,
      actorId: author.id,
      type: 'replied',
      createdAt: now,
    }),
    d.update(threads).set({ lastActivityAt: now }).where(eq(threads.id, threadId)),
  ])
  return toComment(row, author, author.id)
}

export async function editComment(
  env: Env,
  project: ProjectRow,
  actor: Actor,
  commentId: string,
  body: string,
): Promise<Comment> {
  const existing = await liveComment(env, project.id, commentId)
  const author = await resolveActorAuthor(env, project, actor)
  if (existing.authorId !== author.id) throw notYours()

  const now = Date.now()
  const d = db(env)
  await d.batch([
    d.update(comments).set({ body, editedAt: now }).where(eq(comments.id, commentId)),
    d.insert(events).values({
      id: newId(),
      threadId: existing.threadId,
      actorId: author.id,
      type: 'edited',
      createdAt: now,
    }),
    d.update(threads).set({ lastActivityAt: now }).where(eq(threads.id, existing.threadId)),
  ])
  const reactions = (await loadCommentReactions(env, [commentId], author.id)).get(commentId)
  return toComment({ ...existing, body, editedAt: now }, author, author.id, reactions)
}

export async function deleteComment(
  env: Env,
  project: ProjectRow,
  actor: Actor,
  commentId: string,
): Promise<void> {
  const existing = await liveComment(env, project.id, commentId)
  const author = await resolveActorAuthor(env, project, actor)
  if (actor.kind === 'device' && existing.authorId !== author.id) throw notYours()

  const now = Date.now()
  const d = db(env)
  const threadId = existing.threadId
  const noLiveComments = sql`not exists (select 1 from ${comments} where ${comments.threadId} = ${threadId} and ${comments.deletedAt} is null)`
  await d.batch([
    d.update(comments).set({ deletedAt: now }).where(eq(comments.id, commentId)),
    d.insert(events).values({
      id: newId(),
      threadId,
      actorId: author.id,
      type: 'deleted',
      createdAt: now,
    }),
    d.update(threads).set({ lastActivityAt: now }).where(eq(threads.id, threadId)),
    d
      .update(threads)
      .set({ deletedAt: now })
      .where(and(eq(threads.id, threadId), isNull(threads.deletedAt), noLiveComments)),
    d.insert(events).select(
      d
        .select({
          id: sql<string>`${newId()}`.as('id'),
          threadId: sql<string>`${threadId}`.as('thread_id'),
          actorId: sql<string>`${author.id}`.as('actor_id'),
          type: sql<string>`'deleted'`.as('type'),
          meta: sql<null>`null`.as('meta'),
          createdAt: sql<number>`${now}`.as('created_at'),
        })
        .from(threads)
        .where(and(eq(threads.id, threadId), eq(threads.deletedAt, now))),
    ),
  ])
}
