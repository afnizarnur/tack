import {
  type Change,
  type CommentPreview,
  type ElementRecord,
  type Kind,
  type MoveThreadInput,
  type NewThreadInput,
  pagePath,
  type RefreshSpotInput,
  sizeLabel,
  type Thread,
  type ThreadDetail,
  type ThreadSummary,
} from '@tack/shared'
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { db } from '../db/client'
import { authors, comments, events, threads } from '../db/schema'
import type { Env } from '../env'
import {
  alreadyResolved,
  changesAlreadySaved,
  invalidInput,
  keepCannotResolve,
  moved,
  notFound,
  notResolved,
  notYours,
} from '../lib/errors'
import { newId } from '../lib/ids'
import { type Actor, type AuthorRef, ensureAuthor, findDeviceAuthor, toPerson } from './authors'
import { resolveActorAuthor } from './comments'
import type { ProjectRow } from './projects'
import { groupReactions, loadThreadReactions } from './reactions'

const TEXT_CAP = 500
const MARKUP_CAP = 4096
const DEFAULT_LIST_LIMIT = 200
// D1 allows 100 bound parameters per query.
const IDS_PER_QUERY = 90

export type ThreadFilter = {
  status?: 'open' | 'resolved' | 'all'
  pagePath?: string
  kind?: Kind
  limit?: number
}

const creator = alias(authors, 'creator')
const resolver = alias(authors, 'resolver')

const threadSelect = {
  t: threads,
  creatorName: creator.name,
  creatorTokenId: creator.tokenId,
  resolverName: resolver.name,
  resolverTokenId: resolver.tokenId,
  commentCount: sql<number>`(select count(*) from ${comments} where ${comments.threadId} = ${threads.id} and ${comments.deletedAt} is null)`,
}

type ThreadRow = {
  t: typeof threads.$inferSelect
  creatorName: string | null
  creatorTokenId: string | null
  resolverName: string | null
  resolverTokenId: string | null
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
    createdBy: toPerson(t.createdBy, r.creatorName, r.creatorTokenId),
    createdAt: t.createdAt,
    resolvedBy: t.resolvedBy ? toPerson(t.resolvedBy, r.resolverName, r.resolverTokenId) : null,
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

function cappedElement(element: ElementRecord): ElementRecord {
  return {
    text: element.text.slice(0, TEXT_CAP),
    values: element.values,
    markup: element.markup.slice(0, MARKUP_CAP),
  }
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
  const element = cappedElement(input.element)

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

type Previews = Pick<ThreadSummary, 'firstComment' | 'latestComment'>

async function loadPreviews(env: Env, ids: string[]): Promise<Map<string, Previews>> {
  const d = db(env)
  const pages = Array.from({ length: Math.ceil(ids.length / IDS_PER_QUERY) }, (_, i) =>
    ids.slice(i * IDS_PER_QUERY, (i + 1) * IDS_PER_QUERY),
  )
  const edge = (direction: 'asc' | 'desc') => {
    const order = sql.raw(direction)
    return sql`${comments.id} = (select c.id from comments c where c.thread_id = ${comments.threadId} and c.deleted_at is null order by c.created_at ${order}, c.rowid ${order} limit 1)`
  }
  const rows = await Promise.all(
    pages.map((page) =>
      d
        .select({ c: comments, name: authors.name, tokenId: authors.tokenId })
        .from(comments)
        .leftJoin(authors, eq(authors.id, comments.authorId))
        .where(and(inArray(comments.threadId, page), or(edge('asc'), edge('desc'))))
        .orderBy(asc(comments.createdAt), sql`comments.rowid asc`),
    ),
  )
  const previews = new Map<string, Previews>()
  for (const { c, name, tokenId } of rows.flat()) {
    const preview: CommentPreview = {
      author: toPerson(c.authorId, name, tokenId),
      body: c.body,
      createdAt: c.createdAt,
    }
    const first = previews.get(c.threadId)?.firstComment ?? preview
    previews.set(c.threadId, { firstComment: first, latestComment: preview })
  }
  return previews
}

export async function listThreads(
  env: Env,
  projectId: string,
  filter: ThreadFilter = {},
): Promise<ThreadSummary[]> {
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
    .limit(filter.limit ?? DEFAULT_LIST_LIMIT)
  const previews = await loadPreviews(
    env,
    rows.map((row) => row.t.id),
  )
  return rows.map((row) => {
    const thread = toThread(row)
    const { markup: _markup, ...element } = thread.element
    const { firstComment = null, latestComment = null } = previews.get(thread.id) ?? {}
    return { ...thread, element, firstComment, latestComment }
  })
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
  const [commentRows, eventRows, reactionRows] = await Promise.all([
    d
      .select({ c: comments, authorName: authors.name, authorTokenId: authors.tokenId })
      .from(comments)
      .leftJoin(authors, eq(authors.id, comments.authorId))
      .where(and(eq(comments.threadId, threadId), isNull(comments.deletedAt)))
      .orderBy(asc(comments.createdAt), sql`comments.rowid asc`),
    d
      .select({ e: events, actorName: authors.name, actorTokenId: authors.tokenId })
      .from(events)
      .leftJoin(authors, eq(authors.id, events.actorId))
      .where(eq(events.threadId, threadId))
      .orderBy(asc(events.createdAt), sql`events.rowid asc`),
    loadThreadReactions(env, threadId),
  ])
  const reactionsByComment = groupReactions(reactionRows, viewer?.authorId)

  return {
    ...toThread(rows[0]),
    comments: commentRows.map(({ c, authorName, authorTokenId }) => ({
      id: c.id,
      threadId: c.threadId,
      author: toPerson(c.authorId, authorName, authorTokenId),
      body: c.body,
      createdAt: c.createdAt,
      editedAt: c.editedAt,
      mine: viewer?.authorId === c.authorId,
      reactions: reactionsByComment.get(c.id) ?? [],
    })),
    events: eventRows.map(({ e, actorName, actorTokenId }) => ({
      id: e.id,
      type: e.type as ThreadDetail['events'][number]['type'],
      actor: toPerson(e.actorId, actorName, actorTokenId),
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

async function liveThread(env: Env, projectId: string, threadId: string) {
  const rows = await db(env)
    .select({
      status: threads.status,
      kind: threads.kind,
      resolvedChanges: threads.resolvedChanges,
      anchor: threads.anchor,
    })
    .from(threads)
    .where(
      and(eq(threads.id, threadId), eq(threads.projectId, projectId), isNull(threads.deletedAt)),
    )
    .limit(1)
  if (!rows[0]) throw notFound()
  return rows[0]
}

export async function actionAuthor(
  env: Env,
  project: ProjectRow,
  actor: Actor,
): Promise<AuthorRef> {
  if (actor.kind === 'token' || actor.name) return ensureAuthor(env, project.id, actor)
  const author = await findDeviceAuthor(env, project.id, actor.deviceId)
  if (!author) throw invalidInput()
  return author
}

async function detailOrThrow(env: Env, projectId: string, threadId: string, author: AuthorRef) {
  const detail = await getThread(env, projectId, threadId, { authorId: author.id })
  if (!detail) throw notFound()
  return detail
}

export async function moveThread(
  env: Env,
  project: ProjectRow,
  threadId: string,
  input: MoveThreadInput,
  viewer?: { authorId: string },
): Promise<ThreadDetail> {
  await liveThread(env, project.id, threadId)
  await db(env)
    .update(threads)
    .set({
      pagePath: pagePath(input.pageUrl),
      pageUrl: input.pageUrl,
      anchor: input.anchor,
      element: cappedElement(input.element),
      viewportWidth: input.viewport.width,
      viewportHeight: input.viewport.height,
    })
    .where(and(eq(threads.id, threadId), isNull(threads.deletedAt)))
  const detail = await getThread(env, project.id, threadId, viewer)
  if (!detail) throw notFound()
  return detail
}

export async function refreshSpot(
  env: Env,
  project: ProjectRow,
  threadId: string,
  { spot, was }: RefreshSpotInput,
): Promise<void> {
  const { anchor } = await liveThread(env, project.id, threadId)
  const same =
    anchor.selector === was.selector &&
    anchor.offsetX === was.offsetX &&
    anchor.offsetY === was.offsetY
  if (!same) throw moved()
  const updated = await db(env)
    .update(threads)
    .set({ anchor: { ...anchor, spot } })
    .where(and(eq(threads.id, threadId), eq(threads.anchor, anchor), isNull(threads.deletedAt)))
    .returning({ id: threads.id })
  if (!updated[0]) throw moved()
}

export async function resolveThread(
  env: Env,
  project: ProjectRow,
  actor: Actor,
  threadId: string,
  opts: { changes?: Change[]; deployVersion?: string } = {},
): Promise<ThreadDetail> {
  const found = await liveThread(env, project.id, threadId)
  const author = await actionAuthor(env, project, actor)
  if (found.kind === 'keep') throw keepCannotResolve()
  if (found.status === 'resolved') throw alreadyResolved()

  const now = Date.now()
  const d = db(env)
  const [, updated] = await d.batch([
    d.insert(events).select(
      d
        .select({
          id: sql<string>`${newId()}`.as('id'),
          threadId: sql<string>`${threadId}`.as('thread_id'),
          actorId: sql<string>`${author.id}`.as('actor_id'),
          type: sql<string>`'resolved'`.as('type'),
          meta: sql<null>`null`.as('meta'),
          createdAt: sql<number>`${now}`.as('created_at'),
        })
        .from(threads)
        .where(
          and(
            eq(threads.id, threadId),
            eq(threads.projectId, project.id),
            eq(threads.status, 'open'),
            isNull(threads.deletedAt),
          ),
        ),
    ),
    d
      .update(threads)
      .set({
        status: 'resolved',
        resolvedBy: author.id,
        resolvedAt: now,
        resolvedVersion: opts.deployVersion?.trim() || null,
        resolvedChanges: opts.changes ?? null,
        lastActivityAt: now,
      })
      .where(
        and(
          eq(threads.id, threadId),
          eq(threads.projectId, project.id),
          eq(threads.status, 'open'),
          isNull(threads.deletedAt),
        ),
      )
      .returning({ id: threads.id }),
  ])
  if (!updated[0]) throw alreadyResolved()
  return detailOrThrow(env, project.id, threadId, author)
}

export async function reopenThread(
  env: Env,
  project: ProjectRow,
  actor: Actor,
  threadId: string,
): Promise<ThreadDetail> {
  const found = await liveThread(env, project.id, threadId)
  const author = await actionAuthor(env, project, actor)
  if (found.status !== 'resolved') throw notResolved()

  const now = Date.now()
  const d = db(env)
  const [, updated] = await d.batch([
    d.insert(events).select(
      d
        .select({
          id: sql<string>`${newId()}`.as('id'),
          threadId: sql<string>`${threadId}`.as('thread_id'),
          actorId: sql<string>`${author.id}`.as('actor_id'),
          type: sql<string>`'reopened'`.as('type'),
          meta: sql<string>`json_object('resolvedVersion', ${threads.resolvedVersion}, 'resolvedChanges', json(${threads.resolvedChanges}))`.as(
            'meta',
          ),
          createdAt: sql<number>`${now}`.as('created_at'),
        })
        .from(threads)
        .where(
          and(
            eq(threads.id, threadId),
            eq(threads.projectId, project.id),
            eq(threads.status, 'resolved'),
            isNull(threads.deletedAt),
          ),
        ),
    ),
    d
      .update(threads)
      .set({
        status: 'open',
        resolvedBy: null,
        resolvedAt: null,
        resolvedVersion: null,
        resolvedChanges: null,
        lastActivityAt: now,
      })
      .where(
        and(
          eq(threads.id, threadId),
          eq(threads.projectId, project.id),
          eq(threads.status, 'resolved'),
          isNull(threads.deletedAt),
        ),
      )
      .returning({ id: threads.id }),
  ])
  if (!updated[0]) throw notResolved()
  return detailOrThrow(env, project.id, threadId, author)
}

export async function saveResolvedChanges(
  env: Env,
  project: ProjectRow,
  threadId: string,
  changes: Change[],
): Promise<ThreadDetail> {
  const found = await liveThread(env, project.id, threadId)
  if (found.status !== 'resolved') throw notResolved()
  if (found.resolvedChanges !== null) throw changesAlreadySaved()

  const updated = await db(env)
    .update(threads)
    .set({ resolvedChanges: changes })
    .where(
      and(
        eq(threads.id, threadId),
        eq(threads.projectId, project.id),
        eq(threads.status, 'resolved'),
        isNull(threads.resolvedChanges),
        isNull(threads.deletedAt),
      ),
    )
    .returning({ id: threads.id })
  if (!updated[0]) throw changesAlreadySaved()
  const detail = await getThread(env, project.id, threadId)
  if (!detail) throw notFound()
  return detail
}
