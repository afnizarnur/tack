import { cleanAddress, isLocalAddress } from '@tack/shared'
import { and, count, desc, eq, gt, isNull, max, ne, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { comments, invites, projects, threads, tokens, workspaces } from '../db/schema'
import type { Env } from '../env'
import { reviewLinkFor } from './projects'
import { HOST_WORKSPACE } from './workspaces'

export type Prototype = {
  id: string
  name: string
  allowedOrigins: string[]
  open: number
  lastCommentAt: number | null
  link: string | null
}

export type Person = {
  /** The accepted invite that made their space. */
  inviteId: string
  name: string
  email: string
  paused: boolean
  hasToken: boolean
  projects: { name: string; open: number; lastCommentAt: number | null }[]
}

export type WaitingLink = {
  id: string
  name: string
  email: string
  tokenLink: boolean
  expiresAt: number
}

const PAGES_PER_PROJECT = 20

const kept = and(eq(threads.projectId, projects.id), isNull(threads.deletedAt))
const openCount = count(sql`case when ${threads.status} = 'open' then 1 end`)

/** When each project got its newest comment. Resolving a thread also counts as activity on it. */
const lastComments = (env: Env) =>
  db(env)
    .select({ projectId: threads.projectId, at: max(comments.createdAt).as('at') })
    .from(comments)
    .innerJoin(threads, eq(threads.id, comments.threadId))
    .where(and(isNull(comments.deletedAt), isNull(threads.deletedAt)))
    .groupBy(threads.projectId)
    .as('last')

/** The newest pages people commented on, by project. Local ones cannot be shared. */
async function commentedPages(env: Env): Promise<Map<string, string[]>> {
  const d = db(env)
  const newest = d
    .select({
      projectId: threads.projectId,
      pageUrl: threads.pageUrl,
      n: sql<number>`row_number() over (partition by ${threads.projectId} order by ${threads.createdAt} desc)`.as(
        'n',
      ),
    })
    .from(threads)
    .innerJoin(projects, kept)
    .where(
      and(
        eq(projects.workspaceId, HOST_WORKSPACE),
        sql`${threads.pageUrl} not like 'http://localhost:%'`,
        sql`${threads.pageUrl} not like 'http://127.0.0.1%'`,
      ),
    )
    .as('newest')
  const rows = await d
    .select()
    .from(newest)
    .where(sql`${newest.n} <= ${PAGES_PER_PROJECT}`)
    .orderBy(sql`${newest.n}`)
  const pages = new Map<string, string[]>()
  for (const { projectId, pageUrl } of rows) {
    if (isLocalAddress(pageUrl)) continue
    pages.set(projectId, [...(pages.get(projectId) ?? []), cleanAddress(pageUrl)])
  }
  return pages
}

/** The host's own projects. It has counts and no comment text. */
export async function getPrototypes(env: Env): Promise<Prototype[]> {
  const last = lastComments(env)
  const [rows, pages] = await Promise.all([
    db(env)
      .select({ project: projects, open: openCount, lastCommentAt: last.at })
      .from(projects)
      .leftJoin(threads, kept)
      .leftJoin(last, eq(last.projectId, projects.id))
      .where(eq(projects.workspaceId, HOST_WORKSPACE))
      .groupBy(projects.id)
      .orderBy(desc(last.at), desc(projects.createdAt)),
    commentedPages(env),
  ])
  return rows.map(({ project, open, lastCommentAt }) => {
    // Not a page that only matches a wildcard: strangers can register such names, and would get
    // the review code, also a new one.
    const exact = (page: string) => project.allowedOrigins.includes(new URL(page).origin)
    const places = [project.address, ...(pages.get(project.id) ?? []).filter(exact)]
    const link = places.map((place) => reviewLinkFor(project, place)).find((found) => found)
    return {
      id: project.id,
      name: project.name,
      allowedOrigins: project.allowedOrigins,
      open,
      lastCommentAt,
      link: link ?? null,
    }
  })
}

/** Everyone the host invited. Nothing here opens or shows their comments. */
export async function getPeople(env: Env): Promise<{ people: Person[]; waiting: WaitingLink[] }> {
  const d = db(env)
  const last = lastComments(env)
  const [spaces, theirs, waiting] = await Promise.all([
    d
      .select({
        id: workspaces.id,
        inviteId: invites.id,
        name: invites.name,
        email: invites.email,
        pausedAt: workspaces.pausedAt,
        liveTokens: count(tokens.id),
      })
      .from(invites)
      .innerJoin(workspaces, eq(workspaces.id, invites.workspaceId))
      .leftJoin(tokens, and(eq(tokens.workspaceId, workspaces.id), isNull(tokens.revokedAt)))
      // A used token link points at the space too. Only the first invite made it.
      .where(and(isNull(invites.forWorkspaceId), ne(workspaces.id, HOST_WORKSPACE)))
      .groupBy(invites.id)
      .orderBy(desc(invites.acceptedAt)),
    d
      .select({
        workspaceId: projects.workspaceId,
        name: projects.name,
        open: openCount,
        lastCommentAt: last.at,
      })
      .from(projects)
      .leftJoin(threads, kept)
      .leftJoin(last, eq(last.projectId, projects.id))
      .where(ne(projects.workspaceId, HOST_WORKSPACE))
      .groupBy(projects.id)
      .orderBy(desc(last.at), desc(projects.createdAt)),
    d
      .select()
      .from(invites)
      .where(
        and(
          isNull(invites.acceptedAt),
          isNull(invites.revokedAt),
          gt(invites.expiresAt, Date.now()),
        ),
      )
      .orderBy(desc(invites.createdAt)),
  ])
  return {
    people: spaces.map(({ id, pausedAt, liveTokens, ...person }) => ({
      ...person,
      paused: pausedAt !== null,
      hasToken: liveTokens > 0,
      projects: theirs
        .filter((project) => project.workspaceId === id)
        .map(({ name, open, lastCommentAt }) => ({ name, open, lastCommentAt })),
    })),
    waiting: waiting.map(({ id, name, email, forWorkspaceId, expiresAt }) => ({
      id,
      name,
      email,
      tokenLink: forWorkspaceId !== null,
      expiresAt,
    })),
  }
}
