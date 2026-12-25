import { cleanAddress, isLocalAddress } from '@tack/shared'
import { and, count, desc, eq, isNull, max, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { projects, threads } from '../db/schema'
import type { Env } from '../env'
import { reviewLinkFor } from './projects'
import { HOST_WORKSPACE } from './workspaces'

export type Prototype = {
  id: string
  name: string
  allowedOrigins: string[]
  open: number
  lastActivityAt: number | null
  link: string | null
}

const PAGES_PER_PROJECT = 20

const kept = and(eq(threads.projectId, projects.id), isNull(threads.deletedAt))
const openCount = count(sql`case when ${threads.status} = 'open' then 1 end`)
const lastActivity = max(threads.lastActivityAt)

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
  const [rows, pages] = await Promise.all([
    db(env)
      .select({ project: projects, open: openCount, lastActivityAt: lastActivity })
      .from(projects)
      .leftJoin(threads, kept)
      .where(eq(projects.workspaceId, HOST_WORKSPACE))
      .groupBy(projects.id)
      .orderBy(desc(lastActivity), desc(projects.createdAt)),
    commentedPages(env),
  ])
  return rows.map(({ project, open, lastActivityAt }) => {
    const places = [project.address, ...(pages.get(project.id) ?? [])]
    const link = places.map((place) => reviewLinkFor(project, place)).find((found) => found)
    return {
      id: project.id,
      name: project.name,
      allowedOrigins: project.allowedOrigins,
      open,
      lastActivityAt,
      link: link ?? null,
    }
  })
}
