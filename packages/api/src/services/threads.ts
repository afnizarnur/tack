import {
  type Kind,
  type NewThreadInput,
  pagePath,
  sizeLabel,
  type Thread,
  type ThreadDetail,
} from '@stet/shared'
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { db } from '../db/client'
import { authors, comments, events, threads } from '../db/schema'
import type { Env } from '../env'
import { notFound, notYours } from '../lib/errors'
import { newId } from '../lib/ids'
import { type Actor, ensureAuthor } from './authors'
import { resolveActorAuthor } from './comments'
import type { ProjectRow } from './projects'

const TEXT_CAP = 500
const MARKUP_CAP = 4096

export type ThreadFilter = {
  status?: 'open' | 'resolved' | 'all'
  pagePath?: string
  kind?: Kind
}

const creator = alias(authors, 'creator')
const resolver = alias(authors, 'resolver')

const threadSelect = {
  t: threads,
  creatorName: creator.name,
  resolverName: resolver.name,
  commentCount: sql<number>`(select count(*) from ${comments} where ${comments.threadId} = ${threads.id} and ${comments.deletedAt} is null)`,
}

type ThreadRow = {
  t: typeof threads.$inferSelect
  creatorName: string | null
  resolverName: string | null
  commentCount: number
}

function toThread(r: ThreadRow): Thread {
  const t = r.t
  return {
    id: t.id,
    pagePath: t.pagePath,
    pageUrl: t.pageUrl,
    anchor: t.anchor,
    element: t.element,
    viewport: { width: t.viewportWidth, height: t.viewportHeight },
    size: sizeLabel(t.viewportWidth),
    theme: t.theme as Thread['theme'],
    deployVersion: t.deployVersion,
    kind: t.kind as Kind | null,
    status: t.status as Thread['status'],
    createdBy: { id: t.createdBy, name: r.creatorName ?? '' },
    createdAt: t.createdAt,
    resolvedBy: t.resolvedBy ? { id: t.resolvedBy, name: r.resolverName ?? '' } : null,
    resolvedAt: t.resolvedAt,
    resolvedVersion: t.resolvedVersion,
    resolvedChanges: t.resolvedChanges,
    commentCount: Number(r.commentCount),
    lastActivityAt: t.lastActivityAt,
  }
}

function baseQuery(env: Env) {
  return db(env)
    .select(threadSelect)
    .from(threads)
    .leftJoin(creator, eq(creator.id, threads.createdBy))
    .leftJoin(resolver, eq(resolver.id, threads.resolvedBy))
}

export async function createThread(
  env: Env,
  project: ProjectRow,
  actor: Actor,
  input: NewThreadInput,
): Promise<ThreadDetail> {
  const author = await ensureAuthor(env, project.id, actor)
  const now = Date.now()
  const threadId = newId()
  const element = {
    text: input.element.text.slice(0, TEXT_CAP),
    values: input.element.values,
    markup: input.element.markup.slice(0, MARKUP_CAP),
  }

  const d = db(env)
  await d.batch([
    d.insert(threads).values({
      id: threadId,
      projectId: project.id,
      pagePath: pagePath(input.pageUrl),
      pageUrl: input.pageUrl,
      anchor: input.anchor,
      element,
      viewportWidth: input.viewport.width,
      viewportHeight: input.viewport.height,
      theme: input.theme,
      userAgent: input.userAgent,
      deployVersion: input.deployVersion ?? null,
      kind: input.kind ?? null,
      status: 'open',
      createdBy: author.id,
      createdAt: now,
      lastActivityAt: now,
    }),
    d.insert(comments).values({
      id: newId(),
      threadId,
      authorId: author.id,
      body: input.body,
      createdAt: now,
    }),
    d.insert(events).values({
      id: newId(),
      threadId,
      actorId: author.id,
      type: 'created',
      createdAt: now,
    }),
  ])

  const detail = await getThread(env, project.id, threadId, { authorId: author.id })
  if (!detail) throw new Error('thread vanished after insert')
  return detail
}

export async function listThreads(
  env: Env,
  projectId: string,
  filter: ThreadFilter = {},
): Promise<Thread[]> {
  const status = filter.status ?? 'open'
  const rows = await baseQuery(env)
    .where(
      and(
        eq(threads.projectId, projectId),
        isNull(threads.deletedAt),
        status === 'all' ? undefined : eq(threads.status, status),
        filter.pagePath ? eq(threads.pagePath, filter.pagePath) : undefined,
        filter.kind ? eq(threads.kind, filter.kind) : undefined,
      ),
    )
    .orderBy(desc(threads.lastActivityAt), sql`threads.rowid desc`)
  return rows.map(toThread)
}

export async function getThread(
  env: Env,
  projectId: string,
  threadId: string,
  viewer?: { authorId: string },
): Promise<ThreadDetail | null> {
  const rows = await baseQuery(env)
    .where(
      and(eq(threads.id, threadId), eq(threads.projectId, projectId), isNull(threads.deletedAt)),
    )
    .limit(1)
  if (!rows[0]) return null

  const d = db(env)
  const [commentRows, eventRows] = await Promise.all([
    d
      .select({ c: comments, authorName: authors.name })
      .from(comments)
      .leftJoin(authors, eq(authors.id, comments.authorId))
      .where(and(eq(comments.threadId, threadId), isNull(comments.deletedAt)))
      .orderBy(asc(comments.createdAt), asc(comments.id)),
    d
      .select({ e: events, actorName: authors.name })
      .from(events)
      .leftJoin(authors, eq(authors.id, events.actorId))
      .where(eq(events.threadId, threadId))
      .orderBy(asc(events.createdAt), asc(events.id)),
  ])

  return {
    ...toThread(rows[0]),
    comments: commentRows.map(({ c, authorName }) => ({
      id: c.id,
      threadId: c.threadId,
      author: { id: c.authorId, name: authorName ?? '' },
      body: c.body,
      createdAt: c.createdAt,
      editedAt: c.editedAt,
      mine: viewer?.authorId === c.authorId,
    })),
    events: eventRows.map(({ e, actorName }) => ({
      id: e.id,
      type: e.type as ThreadDetail['events'][number]['type'],
      actor: { id: e.actorId, name: actorName ?? '' },
      createdAt: e.createdAt,
    })),
  }
}

export async function deleteThread(
  env: Env,
  project: ProjectRow,
  actor: Actor,
  threadId: string,
): Promise<void> {
  const d = db(env)
  const found = await d
    .select({ createdBy: threads.createdBy })
    .from(threads)
    .where(
      and(eq(threads.id, threadId), eq(threads.projectId, project.id), isNull(threads.deletedAt)),
    )
    .limit(1)
  if (!found[0]) throw notFound()
  const author = await resolveActorAuthor(env, project, actor)
  if (actor.kind === 'device' && found[0].createdBy !== author.id) throw notYours()

  const now = Date.now()
  await d.batch([
    d.update(threads).set({ deletedAt: now, lastActivityAt: now }).where(eq(threads.id, threadId)),
    d.insert(events).values({
      id: newId(),
      threadId,
      actorId: author.id,
      type: 'deleted',
      createdAt: now,
    }),
  ])
}
