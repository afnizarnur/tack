import type { Person } from '@tack/shared'
import { and, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { authors } from '../db/schema'
import type { Env } from '../env'
import { newId } from '../lib/ids'

export type Actor =
  | {
      kind: 'user'
      userId: string
      name: string
      picture: string | null
      isOwner: boolean
      guest: boolean
    }
  | { kind: 'token'; tokenId: string; ownerName: string }

type PersonRow = Pick<
  typeof authors.$inferSelect,
  'name' | 'tokenId' | 'picture' | 'userId' | 'guest'
>

export const personColumns = {
  name: authors.name,
  tokenId: authors.tokenId,
  picture: authors.picture,
  userId: authors.userId,
  guest: authors.guest,
}

export const toPerson = (id: string, row: PersonRow | null | undefined): Person => ({
  id,
  name: row?.name ?? '',
  isAgent: Boolean(row?.tokenId),
  picture: row?.picture ?? null,
  signedIn: Boolean(row?.userId) && !row?.guest,
  guest: Boolean(row?.guest),
})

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
  const values =
    actor.kind === 'user'
      ? { name: actor.name, picture: actor.picture, userId: actor.userId, guest: actor.guest }
      : { name: `Claude, for ${actor.ownerName}`, tokenId: actor.tokenId }
  const match = and(
    eq(authors.projectId, projectId),
    actor.kind === 'user' ? eq(authors.userId, actor.userId) : eq(authors.tokenId, actor.tokenId),
  )

  let row = (await d.select().from(authors).where(match).limit(1))[0]
  if (!row) {
    await d
      .insert(authors)
      .values({ id: newId(), projectId, ...values, createdAt: Date.now() })
      .onConflictDoNothing()
    row = (await d.select().from(authors).where(match).limit(1))[0]
  }
  if (row.name !== values.name) {
    await d.update(authors).set({ name: values.name }).where(eq(authors.id, row.id))
  }
  return toPerson(row.id, { ...row, name: values.name })
}

export const canDelete = (actor: Actor, authorId: string, writtenBy: string): boolean =>
  actor.kind === 'token' || actor.isOwner || authorId === writtenBy
