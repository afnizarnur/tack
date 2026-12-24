import { and, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../db/client'
import { invites, tokens, workspaces } from '../db/schema'
import type { Env } from '../env'
import { invalidInput, notFound } from '../lib/errors'
import { newId, newInviteCode, newSpaceToken, sha256Hex } from '../lib/ids'
import { HOST_WORKSPACE } from './workspaces'

const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000

const InviteInput = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^\P{Cc}+$/u),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
})

export type InviteStatus = 'waiting' | 'accepted' | 'expired' | 'revoked'

export type Invite = {
  id: string
  name: string
  email: string
  status: InviteStatus
  createdAt: number
  expiresAt: number
  acceptedAt: number | null
  revokedAt: number | null
}

type InviteRow = typeof invites.$inferSelect

function statusOf(row: InviteRow): InviteStatus {
  if (row.revokedAt !== null) return 'revoked'
  if (row.acceptedAt !== null) return 'accepted'
  return row.expiresAt > Date.now() ? 'waiting' : 'expired'
}

const toInvite = (row: InviteRow): Invite => ({
  id: row.id,
  name: row.name,
  email: row.email,
  status: statusOf(row),
  createdAt: row.createdAt,
  expiresAt: row.expiresAt,
  acceptedAt: row.acceptedAt,
  revokedAt: row.revokedAt,
})

export async function createInvite(
  env: Env,
  input: { name: string; email: string },
): Promise<{ invite: Invite; code: string }> {
  const parsed = InviteInput.safeParse(input)
  if (!parsed.success) throw invalidInput()
  const code = newInviteCode()
  const now = Date.now()
  const row: InviteRow = {
    id: newId(),
    ...parsed.data,
    codeHash: await sha256Hex(code),
    createdAt: now,
    expiresAt: now + LIFETIME_MS,
    acceptedAt: null,
    revokedAt: null,
    workspaceId: null,
  }
  await db(env).insert(invites).values(row)
  return { invite: toInvite(row), code }
}

export async function listInvites(env: Env): Promise<Invite[]> {
  const rows = await db(env).select().from(invites).orderBy(invites.createdAt)
  return rows.map(toInvite)
}

export async function revokeInvite(
  env: Env,
  id: string,
): Promise<{ wasAccepted: boolean; endedTokens: number }> {
  const d = db(env)
  const revokedAt = Date.now()
  const space = d.select({ id: invites.workspaceId }).from(invites).where(eq(invites.id, id))
  const [, ended, rows] = await d.batch([
    d
      .update(invites)
      .set({ revokedAt })
      .where(and(eq(invites.id, id), isNull(invites.revokedAt))),
    d
      .update(tokens)
      .set({ revokedAt })
      .where(
        and(
          inArray(tokens.workspaceId, space),
          ne(tokens.workspaceId, HOST_WORKSPACE),
          isNull(tokens.revokedAt),
        ),
      )
      .returning({ id: tokens.id }),
    d.select().from(invites).where(eq(invites.id, id)),
  ])
  if (!rows[0]) throw notFound()
  return { wasAccepted: rows[0].acceptedAt !== null, endedTokens: ended.length }
}

const waiting = (codeHash: string, now: number) =>
  and(
    eq(invites.codeHash, codeHash),
    isNull(invites.acceptedAt),
    isNull(invites.revokedAt),
    gt(invites.expiresAt, now),
  )

export async function findInvite(
  env: Env,
  code: string,
): Promise<{ name: string; expiresAt: number } | null> {
  const rows = await db(env)
    .select({ name: invites.name, expiresAt: invites.expiresAt })
    .from(invites)
    .where(waiting(await sha256Hex(code), Date.now()))
    .limit(1)
  return rows[0] ?? null
}

// D1 runs a batch as one transaction. The inserts find a row only if the update spent the invite.
export async function acceptInvite(
  env: Env,
  code: string,
): Promise<{ email: string; token: string } | null> {
  const d = db(env)
  const now = Date.now()
  const workspaceId = newId()
  const token = newSpaceToken()
  const tokenHash = await sha256Hex(token)
  const spentHere = eq(invites.workspaceId, workspaceId)

  const [spent] = await d.batch([
    d
      .update(invites)
      .set({ acceptedAt: now, workspaceId })
      .where(waiting(await sha256Hex(code), now))
      .returning({ email: invites.email }),
    d.insert(workspaces).select(
      d
        .select({
          id: sql<string>`${workspaceId}`.as('id'),
          name: invites.name,
          createdAt: sql<number>`${now}`.as('created_at'),
          ownerEmail: invites.email,
        })
        .from(invites)
        .where(spentHere),
    ),
    d.insert(tokens).select(
      d
        .select({
          id: sql<string>`${newId()}`.as('id'),
          workspaceId: sql<string>`${workspaceId}`.as('workspace_id'),
          ownerName: invites.name,
          hash: sql<string>`${tokenHash}`.as('hash'),
          createdAt: sql<number>`${now}`.as('created_at'),
          revokedAt: sql<null>`null`.as('revoked_at'),
        })
        .from(invites)
        .where(spentHere),
    ),
  ])
  return spent[0] ? { email: spent[0].email, token } : null
}
