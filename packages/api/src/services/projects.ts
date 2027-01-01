import {
  cleanAddress,
  isLocalAddress,
  originAllowed,
  validOriginPattern,
  withReviewCode,
} from '@tack/shared'
import { and, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { projects } from '../db/schema'
import type { Env } from '../env'
import { invalidInput, notFound, projectLimit } from '../lib/errors'
import { newId, newKey, newReviewCode } from '../lib/ids'
import { HOST_WORKSPACE } from './workspaces'

export type ProjectRow = typeof projects.$inferSelect

// For each invited space. The host has no limit.
export const PROJECT_LIMIT = 20

const NAME_MAX = 80
const ORIGINS_MAX = 20
const ORIGIN_MAX_LENGTH = 200
const ADDRESS_MAX_LENGTH = 2000
const ORIGIN_PATTERN = /^https?:\/\/[A-Za-z0-9*][A-Za-z0-9.*-]*(:\d{1,5})?$/

export async function getProjectByKey(env: Env, key: string): Promise<ProjectRow | null> {
  const rows = await db(env).select().from(projects).where(eq(projects.key, key)).limit(1)
  return rows[0] ?? null
}

const inSpace = (workspaceId: string, id: string) =>
  and(eq(projects.workspaceId, workspaceId), eq(projects.id, id))

export async function getProjectById(
  env: Env,
  workspaceId: string,
  id: string,
): Promise<ProjectRow | null> {
  const rows = await db(env).select().from(projects).where(inSpace(workspaceId, id)).limit(1)
  return rows[0] ?? null
}

function cleanName(name: string): string {
  const trimmed = name.trim()
  if (trimmed.length < 1 || trimmed.length > NAME_MAX) throw invalidInput()
  return trimmed
}

function cleanOrigins(origins: string[]): string[] {
  if (origins.length > ORIGINS_MAX) throw invalidInput()
  return origins.map((origin) => {
    const pattern = origin.toLowerCase()
    if (
      pattern.length > ORIGIN_MAX_LENGTH ||
      !ORIGIN_PATTERN.test(pattern) ||
      !validOriginPattern(pattern)
    ) {
      throw invalidInput()
    }
    return pattern
  })
}

function validAddress(address: string, allowedOrigins: string[]): string {
  if (!URL.canParse(address)) throw invalidInput()
  const url = new URL(cleanAddress(address))
  const ok =
    /^https?:$/.test(url.protocol) &&
    !url.username &&
    !url.password &&
    url.href.length <= ADDRESS_MAX_LENGTH &&
    !isLocalAddress(url.href) &&
    originAllowed(url.origin, allowedOrigins)
  if (!ok) throw invalidInput()
  return url.href
}

export async function createProject(
  env: Env,
  workspaceId: string,
  input: { name: string; allowedOrigins?: string[]; address?: string },
): Promise<ProjectRow> {
  const allowedOrigins = cleanOrigins(input.allowedOrigins ?? [])
  const row = {
    id: newId(),
    workspaceId,
    name: cleanName(input.name),
    key: newKey(),
    reviewCode: newReviewCode(),
    allowedOrigins,
    createdAt: Date.now(),
    address: input.address === undefined ? null : validAddress(input.address, allowedOrigins),
    slackUrl: null,
    slackSentAt: null,
    slackWaitingSince: null,
    slackError: null,
  }
  const made = await db(env).run(
    sql`insert into ${projects} (id, workspace_id, name, key, review_code, allowed_origins, created_at, address) select ${row.id}, ${workspaceId}, ${row.name}, ${row.key}, ${row.reviewCode}, ${JSON.stringify(row.allowedOrigins)}, ${row.createdAt}, ${row.address} where ${workspaceId} = ${HOST_WORKSPACE} or (select count(*) from ${projects} where workspace_id = ${workspaceId}) < ${PROJECT_LIMIT}`,
  )
  if (made.meta.changes === 0) throw projectLimit()
  return row
}

export async function updateProject(
  env: Env,
  workspaceId: string,
  id: string,
  patch: {
    name?: string
    allowedOrigins?: string[]
    rotateKey?: boolean
    rotateReviewCode?: boolean
    address?: string | null
  },
): Promise<ProjectRow> {
  const set: Partial<ProjectRow> = {}
  if (patch.name !== undefined) set.name = cleanName(patch.name)
  if (patch.allowedOrigins !== undefined) set.allowedOrigins = cleanOrigins(patch.allowedOrigins)
  if (patch.rotateKey) set.key = newKey()
  if (patch.rotateReviewCode) set.reviewCode = newReviewCode()
  if (patch.address === null) set.address = null
  else if (patch.address !== undefined) {
    const allowed =
      set.allowedOrigins ?? (await getProjectById(env, workspaceId, id))?.allowedOrigins
    if (!allowed) throw notFound()
    set.address = validAddress(patch.address, allowed)
  }

  const d = db(env)
  if (Object.keys(set).length === 0) {
    const rows = await d.select().from(projects).where(inSpace(workspaceId, id)).limit(1)
    if (!rows[0]) throw notFound()
    return rows[0]
  }
  const updated = await d.update(projects).set(set).where(inSpace(workspaceId, id)).returning()
  if (!updated[0]) throw notFound()
  return updated[0]
}

export async function listProjects(env: Env, workspaceId: string): Promise<ProjectRow[]> {
  return db(env)
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, workspaceId))
    .orderBy(projects.createdAt)
}

export function projectSetup(
  project: Pick<ProjectRow, 'key' | 'reviewCode'>,
  baseUrl: string,
): { snippet: string; reviewParam: string } {
  return {
    snippet: `<script src="${baseUrl}/loader.js" data-tack-key="${project.key}" defer></script>`,
    reviewParam: `?review=${project.reviewCode}`,
  }
}

/** The full link to share. Never puts the code on an address the project does not allow now. */
export function reviewLinkFor(
  project: Pick<ProjectRow, 'reviewCode' | 'allowedOrigins'>,
  address: string | null,
): string | null {
  if (!address) return null
  // Not the text as it came: a space in it would end the link early where people paste it.
  const url = new URL(address)
  if (url.username || url.password || !originAllowed(url.origin, project.allowedOrigins)) {
    return null
  }
  return withReviewCode(url.href, project.reviewCode)
}

/** What an assistant may see of a project. The Slack address stays out of it. */
export function withSetup(row: ProjectRow, baseUrl: string) {
  const { slackUrl, slackSentAt: _sent, slackWaitingSince: _waiting, slackError, ...project } = row
  return {
    ...project,
    slack: slackUrl ? (slackError ? 'failing' : 'connected') : null,
    ...projectSetup(project, baseUrl),
    reviewLink: reviewLinkFor(project, project.address),
  }
}
