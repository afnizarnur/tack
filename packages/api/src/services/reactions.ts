import { type Comment, REACTIONS, type ReactionEmoji } from '@stet/shared'
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { authors, comments, reactions } from '../db/schema'
import type { Env } from '../env'
import { newId } from '../lib/ids'
import type { Actor } from './authors'
import { toPerson } from './authors'
import { liveComment, toComment } from './comments'
import type { ProjectRow } from './projects'
import { actionAuthor } from './threads'

const MAX_NAMES = 10

type ReactionRow = { commentId: string; authorId: string; emoji: string; name: string | null }

const reactionSelect = {
  commentId: reactions.commentId,
  authorId: reactions.authorId,
  emoji: reactions.emoji,
  name: authors.name,
}

export function groupReactions(
  rows: ReactionRow[],
  viewerId: string | undefined,
): Map<string, Comment['reactions']> {
  const byComment = new Map<string, Map<string, ReactionRow[]>>()
  for (const row of rows) {
    const emojis = byComment.get(row.commentId) ?? new Map<string, ReactionRow[]>()
    const list = emojis.get(row.emoji) ?? []
    list.push(row)
    emojis.set(row.emoji, list)
    byComment.set(row.commentId, emojis)
  }
  const result = new Map<string, Comment['reactions']>()
  for (const [commentId, emojis] of byComment) {
    result.set(
      commentId,
      REACTIONS.flatMap((emoji) => {
        const list = emojis.get(emoji)
        if (!list) return []
        return [
          {
            emoji,
            count: list.length,
            mine: viewerId !== undefined && list.some((r) => r.authorId === viewerId),
            names: list.slice(0, MAX_NAMES).map((r) => r.name ?? ''),
          },
        ]
      }),
    )
  }
  return result
}

export function loadThreadReactions(env: Env, threadId: string): Promise<ReactionRow[]> {
  return db(env)
    .select(reactionSelect)
    .from(reactions)
    .innerJoin(comments, eq(comments.id, reactions.commentId))
    .leftJoin(authors, eq(authors.id, reactions.authorId))
    .where(and(eq(comments.threadId, threadId), isNull(comments.deletedAt)))
    .orderBy(asc(reactions.createdAt), sql`reactions.rowid asc`)
}

export async function loadCommentReactions(
  env: Env,
  commentIds: string[],
  viewerId: string | undefined,
): Promise<Map<string, Comment['reactions']>> {
  const rows = await db(env)
    .select(reactionSelect)
    .from(reactions)
    .leftJoin(authors, eq(authors.id, reactions.authorId))
    .where(inArray(reactions.commentId, commentIds))
    .orderBy(asc(reactions.createdAt), sql`reactions.rowid asc`)
  return groupReactions(rows, viewerId)
}

export async function setReaction(
  env: Env,
  project: ProjectRow,
  actor: Actor,
  commentId: string,
  emoji: ReactionEmoji,
  on: boolean,
): Promise<Comment> {
  const existing = await liveComment(env, project.id, commentId)
  const viewer = await actionAuthor(env, project, actor)
  const d = db(env)
  if (on) {
    await d
      .insert(reactions)
      .values({ id: newId(), commentId, authorId: viewer.id, emoji, createdAt: Date.now() })
      .onConflictDoNothing()
  } else {
    await d
      .delete(reactions)
      .where(
        and(
          eq(reactions.commentId, commentId),
          eq(reactions.authorId, viewer.id),
          eq(reactions.emoji, emoji),
        ),
      )
  }
  const [authorRows, grouped] = await Promise.all([
    d
      .select({ name: authors.name, tokenId: authors.tokenId })
      .from(authors)
      .where(eq(authors.id, existing.authorId))
      .limit(1),
    loadCommentReactions(env, [commentId], viewer.id),
  ])
  const author = toPerson(
    existing.authorId,
    authorRows[0]?.name ?? null,
    authorRows[0]?.tokenId ?? null,
  )
  return toComment(existing, author, viewer.id, grouped.get(commentId))
}
