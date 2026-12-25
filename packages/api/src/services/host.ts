import { and, eq, gt } from 'drizzle-orm'
import { db } from '../db/client'
import { identities, members, sessions, users } from '../db/schema'
import type { Env } from '../env'
import { sha256Hex } from '../lib/ids'
import { spendAdminLink } from './admin-links'
import { createSession } from './sessions'
import { type GoogleProfile, isOwner, normalEmail, PROVIDER, signInUser } from './users'
import { HOST_WORKSPACE } from './workspaces'

// Stands where a project's id would be. Those are UUIDs, so a sign-in for the
// admin page never works on a prototype, and the other way round.
export const ADMIN_PAGE = 'admin'

export const HOST_SESSION_SECONDS = 7 * 24 * 60 * 60

// Stands where a person's id would be, for a sign-in from a link. It belongs to the Tack and not to
// a person, so nobody becomes the owner and the owner email still works later.
const LINK_HOST = 'host'

export type Host = { name: string; email: string | null }

async function mayBeHost(env: Env, profile: GoogleProfile): Promise<boolean> {
  const [known] = await db(env)
    .select({ userId: identities.userId })
    .from(identities)
    .where(and(eq(identities.provider, PROVIDER), eq(identities.subject, profile.subject)))
    .limit(1)
  if (known && (await isOwner(env, HOST_WORKSPACE, known.userId))) return true
  // The email only counts until someone owns the space.
  const email = normalEmail(profile.email)
  if (!email || email !== normalEmail(env.OWNER_EMAIL ?? '')) return false
  const owners = await db(env)
    .select({ userId: members.userId })
    .from(members)
    .where(and(eq(members.workspaceId, HOST_WORKSPACE), eq(members.role, 'owner')))
    .limit(1)
  return owners.length === 0
}

/** Returns a session key, or null for anyone but the host. Strangers are not saved. */
export async function signInHost(
  env: Env,
  profile: GoogleProfile,
  origin: string,
): Promise<string | null> {
  if (!(await mayBeHost(env, profile))) return null
  const user = await signInUser(env, profile)
  // Someone else can have become the owner in between.
  if (!(await isOwner(env, HOST_WORKSPACE, user.id))) return null
  return createSession(
    env,
    { userId: user.id, projectId: ADMIN_PAGE, origin },
    HOST_SESSION_SECONDS * 1000,
  )
}

/** Returns a session key, or null when the link was used, is too old or never existed. */
export async function signInWithLink(
  env: Env,
  code: string,
  origin: string,
): Promise<string | null> {
  if (!(await spendAdminLink(env, code))) return null
  return createSession(
    env,
    { userId: LINK_HOST, projectId: ADMIN_PAGE, origin },
    HOST_SESSION_SECONDS * 1000,
  )
}

export async function findHost(env: Env, key: string, origin: string): Promise<Host | null> {
  if (!key) return null
  const [row] = await db(env)
    .select({ userId: sessions.userId, role: members.role, name: users.name, email: users.email })
    .from(sessions)
    .leftJoin(users, eq(users.id, sessions.userId))
    .leftJoin(
      members,
      and(
        eq(members.workspaceId, HOST_WORKSPACE),
        eq(members.userId, sessions.userId),
        eq(members.role, 'owner'),
      ),
    )
    .where(
      and(
        eq(sessions.hash, await sha256Hex(key)),
        eq(sessions.projectId, ADMIN_PAGE),
        eq(sessions.origin, origin),
        gt(sessions.expiresAt, Date.now()),
      ),
    )
    .limit(1)
  if (!row) return null
  if (row.userId === LINK_HOST) return { name: env.HOST_NAME?.trim() || 'Your Tack', email: null }
  return row.role && row.name !== null ? { name: row.name, email: row.email } : null
}
