import { validOriginPattern } from '@tack/shared'
import { eq } from 'drizzle-orm'
import { db } from '../db/client'
import { projects } from '../db/schema'
import type { Env } from '../env'
import { invalidInput, notFound } from '../lib/errors'
import { newId, newKey, newReviewCode } from '../lib/ids'

export type ProjectRow = typeof projects.$inferSelect

const NAME_MAX = 80
const ORIGINS_MAX = 20
const ORIGIN_MAX_LENGTH = 200
const ORIGIN_PATTERN = /^https?:\/\/[A-Za-z0-9*][A-Za-z0-9.*-]*(:\d{1,5})?$/

export async function getProjectByKey(env: Env, key: string): Promise<ProjectRow | null> {
  const rows = await db(env).select().from(projects).where(eq(projects.key, key)).limit(1)
  return rows[0] ?? null
}

export async function getProjectById(env: Env, id: string): Promise<ProjectRow | null> {
  const rows = await db(env).select().from(projects).where(eq(projects.id, id)).limit(1)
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

export async function createProject(
  env: Env,
  input: { name: string; allowedOrigins?: string[] },
): Promise<ProjectRow> {
  const row = {
    id: newId(),
    workspaceId: 'default',
    name: cleanName(input.name),
    key: newKey(),
    reviewCode: newReviewCode(),
    allowedOrigins: cleanOrigins(input.allowedOrigins ?? []),
    createdAt: Date.now(),
  }
  await db(env).insert(projects).values(row)
  return row
}

export async function updateProject(
  env: Env,
  id: string,
  patch: {
    name?: string
    allowedOrigins?: string[]
    rotateKey?: boolean
    rotateReviewCode?: boolean
  },
): Promise<ProjectRow> {
  const set: Partial<ProjectRow> = {}
  if (patch.name !== undefined) set.name = cleanName(patch.name)
  if (patch.allowedOrigins !== undefined) set.allowedOrigins = cleanOrigins(patch.allowedOrigins)
  if (patch.rotateKey) set.key = newKey()
  if (patch.rotateReviewCode) set.reviewCode = newReviewCode()

  const d = db(env)
  if (Object.keys(set).length === 0) {
    const rows = await d.select().from(projects).where(eq(projects.id, id)).limit(1)
    if (!rows[0]) throw notFound()
    return rows[0]
  }
  const updated = await d.update(projects).set(set).where(eq(projects.id, id)).returning()
  if (!updated[0]) throw notFound()
  return updated[0]
}

export async function listProjects(env: Env): Promise<ProjectRow[]> {
  return db(env).select().from(projects).orderBy(projects.createdAt)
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

export function withSetup(project: ProjectRow, baseUrl: string) {
  return { ...project, ...projectSetup(project, baseUrl) }
}
