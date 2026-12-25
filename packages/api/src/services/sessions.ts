import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { authRequests, blocks, members, sessions, users } from '../db/schema'
import type { Env } from '../env'
import { base64UrlSha256, newId, newSecret, newSessionKey, sha256Hex } from '../lib/ids'
import type { ProjectRow } from './projects'

const DAY_MS = 24 * 60 * 60 * 1000
export const REQUEST_SECONDS = 600
const CODE_MS = 60_000
const SESSION_MS = 30 * DAY_MS
// Longer, because a guest who is forgotten cannot get their comments back.
export const GUEST_SESSION_MS = 365 * DAY_MS

export type Viewer = {
  userId: string
  name: string
  picture: string | null
  isOwner: boolean
  isBlocked: boolean
  guest: boolean
}

export type AuthRequest = typeof authRequests.$inferSelect

export const deleteEndedSessions = (env: Env, now: number) =>
  db(env).delete(sessions).where(lt(sessions.expiresAt, now))

export async function createAuthRequest(
  env: Env,
  input: { projectId: string; origin: string; challenge: string },
  stateEnd = '',
): Promise<{ id: string; state: string; cookieSecret: string; nonce: string }> {
  const d = db(env)
  const now = Date.now()
  const id = newId()
  const state = `${id}.${newSecret()}${stateEnd}`
  const cookieSecret = newSecret()
  const nonce = newSecret()
  await d.batch([
    d.delete(authRequests).where(lt(authRequests.expiresAt, now)),
    deleteEndedSessions(env, now),
    d.insert(authRequests).values({
      ...input,
      id,
      stateHash: await sha256Hex(state),
      cookieHash: await sha256Hex(cookieSecret),
      nonce,
      createdAt: now,
      expiresAt: now + REQUEST_SECONDS * 1000,
    }),
  ])
  return { id, state, cookieSecret, nonce }
}

export async function spendAuthRequest(
  env: Env,
  state: string,
  cookieSecret: string,
): Promise<AuthRequest | null> {
  const now = Date.now()
  const rows = await db(env)
    .update(authRequests)
    .set({ usedAt: now })
    .where(
      and(
        eq(authRequests.stateHash, await sha256Hex(state)),
        eq(authRequests.cookieHash, await sha256Hex(cookieSecret)),
        isNull(authRequests.usedAt),
        gt(authRequests.expiresAt, now),
      ),
    )
    .returning()
  return rows[0] ?? null
}

export async function issueCode(env: Env, requestId: string, userId: string): Promise<string> {
  const code = newSecret()
  const codeExpiresAt = Date.now() + CODE_MS
  await db(env)
    .update(authRequests)
    .set({ userId, codeHash: await sha256Hex(code), codeExpiresAt, expiresAt: codeExpiresAt })
    .where(eq(authRequests.id, requestId))
  return code
}

export async function spendCode(
  env: Env,
  input: { code: string; secret: string; projectId: string; origin: string },
): Promise<string | null> {
  const rows = await db(env)
    .delete(authRequests)
    .where(
      and(
        eq(authRequests.codeHash, await sha256Hex(input.code)),
        eq(authRequests.challenge, await base64UrlSha256(input.secret)),
        eq(authRequests.projectId, input.projectId),
        eq(authRequests.origin, input.origin),
        gt(authRequests.codeExpiresAt, Date.now()),
      ),
    )
    .returning({ userId: authRequests.userId })
  return rows[0]?.userId ?? null
}

export async function createSession(
  env: Env,
  input: { userId: string; projectId: string; origin: string },
  lifetimeMs = SESSION_MS,
): Promise<string> {
  const key = newSessionKey()
  const now = Date.now()
  await db(env)
    .insert(sessions)
    .values({
      ...input,
      id: newId(),
      hash: await sha256Hex(key),
      createdAt: now,
      lastUsedAt: now,
      expiresAt: now + lifetimeMs,
    })
  return key
}

export async function endSession(env: Env, key: string): Promise<void> {
  if (!key) return
  await db(env)
    .delete(sessions)
    .where(eq(sessions.hash, await sha256Hex(key)))
}

export async function findViewer(
  env: Env,
  key: string,
  project: ProjectRow,
  origin: string | undefined,
): Promise<Viewer | null> {
  if (!key || !origin) return null
  const d = db(env)
  const now = Date.now()
  const rows = await d
    .select({
      sessionId: sessions.id,
      lastUsedAt: sessions.lastUsedAt,
      userId: users.id,
      name: users.name,
      picture: users.picture,
      guest: users.guest,
      isOwner: sql<number>`${members.role} is 'owner'`,
      isBlocked: sql<number>`${blocks.userId} is not null`,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(
      members,
      and(eq(members.workspaceId, project.workspaceId), eq(members.userId, sessions.userId)),
    )
    .leftJoin(
      blocks,
      and(eq(blocks.workspaceId, project.workspaceId), eq(blocks.userId, sessions.userId)),
    )
    .where(
      and(
        eq(sessions.hash, await sha256Hex(key)),
        eq(sessions.projectId, project.id),
        eq(sessions.origin, origin),
        gt(sessions.expiresAt, now),
      ),
    )
    .limit(1)
  const row = rows[0]
  if (!row) return null
  if (now - row.lastUsedAt > DAY_MS) {
    await d
      .update(sessions)
      .set({ lastUsedAt: now, expiresAt: now + (row.guest ? GUEST_SESSION_MS : SESSION_MS) })
      .where(eq(sessions.id, row.sessionId))
  }
  return {
    userId: row.userId,
    name: row.name,
    picture: row.picture,
    isOwner: Boolean(row.isOwner),
    isBlocked: Boolean(row.isBlocked),
    guest: row.guest,
  }
}
