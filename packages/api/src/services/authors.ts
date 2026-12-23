import type { Person } from '@tack/shared'
import { and, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { authors } from '../db/schema'
import type { Env } from '../env'
import { newId } from '../lib/ids'

export type Actor =
  | { kind: 'device'; deviceId: string; name: string }
  | { kind: 'token'; tokenId: string; ownerName: string }

type PersonRow = Pick<typeof authors.$inferSelect, 'name' | 'tokenId' | 'picture' | 'userId'>

export const personColumns = {
  name: authors.name,
  tokenId: authors.tokenId,
  picture: authors.picture,
  userId: authors.userId,
}

export const toPerson = (id: string, row: PersonRow | null | undefined): Person => ({
  id,
  name: row?.name ?? '',
  isAgent: Boolean(row?.tokenId),
  picture: row?.picture ?? null,
  signedIn: Boolean(row?.userId),
})

export async function findDeviceAuthor(
  env: Env,
  projectId: string,
  deviceId: string,
): Promise<Person | null> {
  const rows = await db(env)
    .select()
    .from(authors)
    .where(and(eq(authors.projectId, projectId), eq(authors.deviceId, deviceId)))
    .limit(1)
  return rows[0] ? toPerson(rows[0].id, rows[0]) : null
}

export async function findUserAuthor(
  env: Env,
  projectId: string,
  userId: string,
): Promise<Person | null> {
  const rows = await db(env)
    .select()
    .from(authors)
    .where(and(eq(authors.userId, userId), eq(authors.projectId, projectId)))
    .limit(1)
  return rows[0] ? toPerson(rows[0].id, rows[0]) : null
}

export async function ensureAuthor(env: Env, projectId: string, actor: Actor): Promise<Person> {
  const d = db(env)
  const name = actor.kind === 'device' ? actor.name : `Claude, for ${actor.ownerName}`
  const match =
    actor.kind === 'device'
      ? and(eq(authors.projectId, projectId), eq(authors.deviceId, actor.deviceId))
      : and(eq(authors.projectId, projectId), eq(authors.tokenId, actor.tokenId))

  let row = (await d.select().from(authors).where(match).limit(1))[0]
  if (!row) {
    await d
      .insert(authors)
      .values({
        id: newId(),
        projectId,
        name,
        deviceId: actor.kind === 'device' ? actor.deviceId : null,
        tokenId: actor.kind === 'token' ? actor.tokenId : null,
        createdAt: Date.now(),
      })
      .onConflictDoNothing()
    row = (await d.select().from(authors).where(match).limit(1))[0]
  }
  if (row.name !== name) {
    await d.update(authors).set({ name }).where(eq(authors.id, row.id))
  }
  return toPerson(row.id, { ...row, name })
}
