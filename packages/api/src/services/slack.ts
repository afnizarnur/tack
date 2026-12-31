import { and, asc, eq, gt, isNotNull, isNull, lte, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { authors, comments, projects, threads, workspaces } from '../db/schema'
import type { Env } from '../env'
import { invalidInput, loggable } from '../lib/errors'
import type { Actor } from './authors'
import type { ProjectRow } from './projects'
import { slackMessage, testMessage } from './slack-message'

/** How long the first new comment waits, so that the ones after it can go in the same message. */
export const GROUP_MS = 2 * 60_000
/** A comment gets its time just before it is saved. This leaves room for one that is on its way. */
const SETTLE_MS = 5_000
/** Cloudflare's free plan allows 50 requests to other sites in one run. */
const PROJECTS_PER_RUN = 40
const AT_ONCE = 5
const TIMEOUT_MS = 8_000

// Nothing else, or Tack could be told to send requests to any site.
const SLACK_ADDRESS =
  /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9]+$/

type Outcome = { sent: true } | { refused: string } | { later: true }

async function post(url: string, message: object): Promise<Outcome> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const answer = (await res.text()).trim()
    if (res.ok) return { sent: true }
    if (res.status === 429 || res.status < 400 || res.status >= 500) return { later: true }
    // Slack answers with a word, such as no_service. Anything else is not worth keeping.
    return { refused: /^[a-z_]{1,60}$/.test(answer) ? answer : `http_${res.status}` }
  } catch {
    return { later: true }
  }
}

export async function connectSlack(
  env: Env,
  project: ProjectRow,
  address: string | null,
): Promise<{ slack: 'connected' | null } | { refused: string }> {
  const save = (slackUrl: string | null) =>
    db(env)
      .update(projects)
      .set({
        slackUrl,
        slackSentAt: slackUrl ? Date.now() : null,
        slackWaitingSince: null,
        slackError: null,
      })
      .where(eq(projects.id, project.id))

  if (address === null) {
    await save(null)
    return { slack: null }
  }
  const url = address.trim()
  if (!SLACK_ADDRESS.test(url)) throw invalidInput()
  const outcome = await post(url, testMessage(project.name))
  if ('refused' in outcome) return outcome
  if ('later' in outcome) return { refused: 'no_answer' }
  await save(url)
  return { slack: 'connected' }
}

/** Goes in the same batch as a new comment. Empty when there is nothing to tell Slack. */
export function markWaiting(env: Env, project: ProjectRow, actor: Actor, now: number) {
  if (!project.slackUrl || project.slackError || actor.kind !== 'user') return []
  return [
    db(env)
      .update(projects)
      .set({ slackWaitingSince: sql`coalesce(${projects.slackWaitingSince}, ${now})` })
      .where(and(eq(projects.id, project.id), isNotNull(projects.slackUrl))),
  ]
}

const byPeople = and(isNull(authors.tokenId), isNull(comments.deletedAt), isNull(threads.deletedAt))

async function sendFor(env: Env, project: ProjectRow, now: number): Promise<void> {
  const { slackUrl, slackWaitingSince } = project
  if (!slackUrl || slackWaitingSince === null) return
  const d = db(env)
  const still = and(eq(projects.id, project.id), eq(projects.slackUrl, slackUrl))

  // Takes the turn, so a run that overlaps does not send the same. If this one fails, the comments
  // wait again from now.
  const turn = await d
    .update(projects)
    .set({ slackWaitingSince: now })
    .where(and(still, eq(projects.slackWaitingSince, slackWaitingSince)))
    .returning({ id: projects.id })
  if (turn.length === 0) return

  const since = project.slackSentAt ?? 0
  const until = now - SETTLE_MS
  const found = await d
    .select({
      threadId: threads.id,
      pageUrl: threads.pageUrl,
      author: authors.name,
      body: comments.body,
      isReply: sql<number>`${comments.createdAt} > ${threads.createdAt}`,
      createdAt: comments.createdAt,
    })
    .from(threads)
    .innerJoin(comments, eq(comments.threadId, threads.id))
    .innerJoin(authors, eq(authors.id, comments.authorId))
    .where(
      and(
        eq(threads.projectId, project.id),
        gt(threads.lastActivityAt, since),
        gt(comments.createdAt, since),
        lte(comments.createdAt, until),
        byPeople,
      ),
    )
    .orderBy(asc(comments.createdAt))

  if (found.length > 0) {
    const message = slackMessage(
      project,
      found.map((comment) => ({ ...comment, isReply: Boolean(comment.isReply) })),
    )
    const outcome = await post(slackUrl, message)
    if ('later' in outcome) return
    if ('refused' in outcome) {
      await d
        .update(projects)
        .set({ slackError: outcome.refused, slackWaitingSince: null })
        .where(still)
      return
    }
  }
  const next = sql<number | null>`(
    select min(${comments.createdAt}) from ${comments}
    join ${threads} on ${threads.id} = ${comments.threadId}
    join ${authors} on ${authors.id} = ${comments.authorId}
    where ${threads.projectId} = ${project.id} and ${threads.lastActivityAt} > ${until}
      and ${comments.createdAt} > ${until} and ${byPeople}
  )`
  await d.update(projects).set({ slackSentAt: until, slackWaitingSince: next }).where(still)
}

/** Tells Slack about new comments, for every project where the first one has waited long enough. */
export async function sendWaiting(env: Env, now: number): Promise<void> {
  const rows = await db(env)
    .select({ project: projects })
    .from(projects)
    .leftJoin(workspaces, eq(workspaces.id, projects.workspaceId))
    .where(
      and(
        isNotNull(projects.slackUrl),
        isNull(projects.slackError),
        lte(projects.slackWaitingSince, now - GROUP_MS),
        isNull(workspaces.pausedAt),
      ),
    )
    .orderBy(asc(projects.slackWaitingSince))
    .limit(PROJECTS_PER_RUN)
  for (let i = 0; i < rows.length; i += AT_ONCE) {
    const results = await Promise.allSettled(
      rows.slice(i, i + AT_ONCE).map(({ project }) => sendFor(env, project, now)),
    )
    for (const result of results) {
      if (result.status === 'rejected') console.error(loggable(result.reason))
    }
  }
}
