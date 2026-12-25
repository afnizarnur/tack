import { and, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { authors, identities, members, users, workspaces } from '../db/schema'
import type { Env } from '../env'
import { newId } from '../lib/ids'
import { HOST_WORKSPACE } from './workspaces'

export type GoogleProfile = {
  subject: string
  email: string
  name: string
  picture: string | null
}

export type SignedInUser = { id: string; name: string; picture: string | null; guest: boolean }

export const PROVIDER = 'google'
const NAME_MAX = 60

function cleanName(name: string): string {
  let out = ''
  for (const { segment } of new Intl.Segmenter().segment(name.trim())) {
    if (out.length + segment.length > NAME_MAX) break
    out += segment
  }
  return out.trim() || 'Someone'
}

function cleanPicture(picture: string | null): string | null {
  if (!picture || !URL.canParse(picture)) return null
  const { protocol, hostname } = new URL(picture)
  return protocol === 'https:' && hostname.endsWith('.googleusercontent.com') ? picture : null
}

export async function signInUser(env: Env, profile: GoogleProfile): Promise<SignedInUser> {
  const d = db(env)
  const now = Date.now()
  const name = cleanName(profile.name)
  const picture = cleanPicture(profile.picture)
  const newUserId = newId()

  await d.batch([
    d
      .insert(identities)
      .values({
        id: newId(),
        provider: PROVIDER,
        subject: profile.subject,
        userId: newUserId,
        createdAt: now,
      })
      .onConflictDoNothing(),
    d.insert(users).select(
      d
        .select({
          id: identities.userId,
          name: sql<string>`${name}`.as('name'),
          email: sql<string>`${profile.email}`.as('email'),
          picture: sql<string | null>`${picture}`.as('picture'),
          createdAt: sql<number>`${now}`.as('created_at'),
          updatedAt: sql<number>`${now}`.as('updated_at'),
          guest: sql<boolean>`0`.as('guest'),
        })
        .from(identities)
        .where(eq(identities.userId, newUserId)),
    ),
  ])
  const [{ userId: id }] = await d
    .select({ userId: identities.userId })
    .from(identities)
    .where(and(eq(identities.provider, PROVIDER), eq(identities.subject, profile.subject)))
    .limit(1)
  await d.batch([
    d
      .update(users)
      .set({ name, email: profile.email, picture, updatedAt: now })
      .where(eq(users.id, id)),
    d.update(authors).set({ name, picture }).where(eq(authors.userId, id)),
  ])
  await claimSpaces(env, id, profile.email)
  return { id, name, picture, guest: false }
}

export const normalEmail = (email: string): string => email.trim().toLowerCase()

async function claimSpaces(env: Env, userId: string, email: string): Promise<void> {
  const address = normalEmail(email)
  if (!address) return
  const hosted = address === normalEmail(env.OWNER_EMAIL ?? '') ? HOST_WORKSPACE : null
  await db(env).run(
    sql`insert into ${members} (workspace_id, user_id, role, created_at) select w.id, ${userId}, 'owner', ${Date.now()} from ${workspaces} w where (w.owner_email = ${address} or w.id = ${hosted}) and w.paused_at is null and not exists (select 1 from ${members} m where m.workspace_id = w.id and m.role = 'owner')`,
  )
}

export async function isOwner(env: Env, workspaceId: string, userId: string): Promise<boolean> {
  const rows = await db(env)
    .select({ userId: members.userId })
    .from(members)
    .where(
      and(
        eq(members.workspaceId, workspaceId),
        eq(members.userId, userId),
        eq(members.role, 'owner'),
      ),
    )
    .limit(1)
  return rows.length > 0
}

export async function getUser(env: Env, id: string): Promise<SignedInUser | null> {
  const rows = await db(env)
    .select({ id: users.id, name: users.name, picture: users.picture, guest: users.guest })
    .from(users)
    .where(eq(users.id, id))
    .limit(1)
  return rows[0] ?? null
}
