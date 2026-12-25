import type { Me } from '@tack/shared'
import { eq } from 'drizzle-orm'
import { db } from '../db/client'
import { authors, users } from '../db/schema'
import type { Env } from '../env'
import { newId } from '../lib/ids'
import { claimAuthor } from './claim'
import { createSession, deleteEndedSessions, GUEST_SESSION_MS } from './sessions'

export async function createGuest(
  env: Env,
  input: { projectId: string; deviceId: string; origin: string; name: string },
): Promise<{ sessionKey: string; me: Me }> {
  const { projectId, deviceId, origin, name } = input
  const d = db(env)
  const now = Date.now()
  const user = { id: newId(), name, picture: null, guest: true }
  await d.batch([
    deleteEndedSessions(env, now),
    d.insert(users).values({ ...user, email: '', createdAt: now, updatedAt: now }),
  ])
  const author = await claimAuthor(env, { projectId, deviceId, user })
  const sessionKey = await createSession(
    env,
    { userId: user.id, projectId, origin },
    GUEST_SESSION_MS,
  )
  const me = { id: author.id, name, picture: null, isOwner: false, isBlocked: false, guest: true }
  return { sessionKey, me }
}

export async function renameGuest(env: Env, userId: string, name: string): Promise<void> {
  const d = db(env)
  await d.batch([
    d.update(users).set({ name, updatedAt: Date.now() }).where(eq(users.id, userId)),
    d.update(authors).set({ name }).where(eq(authors.userId, userId)),
  ])
}
