import { and, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../db/client'
import { invites, tokens, workspaces } from '../db/schema'
import type { Env } from '../env'
import { invalidInput, notAccepted, notFound } from '../lib/errors'
import { newId, newInviteCode, newSpaceToken, sha256Hex } from '../lib/ids'
import { HOST_WORKSPACE, isPaused } from './workspaces'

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
  /** True for a link that gives an existing space a new token. */
  tokenLink: boolean
  paused: boolean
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

const toInvite = (row: InviteRow, paused = false): Invite => ({
  id: row.id,
  name: row.name,
  email: row.email,
  status: statusOf(row),
  tokenLink: row.forWorkspaceId !== null,
  paused,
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
  const { row, code } = await newRow(parsed.data)
  await db(env).insert(invites).values(row)
  return { invite: toInvite(row), code }
}

async function newRow(
  person: { name: string; email: string },
  forWorkspaceId: string | null = null,
): Promise<{ row: InviteRow; code: string }> {
  const code = newInviteCode()
  const now = Date.now()
  const row = {
    id: newId(),
    name: person.name,
    email: person.email,
    codeHash: await sha256Hex(code),
    createdAt: now,
    expiresAt: now + LIFETIME_MS,
    acceptedAt: null,
    revokedAt: null,
    workspaceId: null,
    forWorkspaceId,
    tokenId: null,
  }
  return { row, code }
}

async function acceptedInvite(env: Env, id: string): Promise<InviteRow & { workspaceId: string }> {
  const [row] = await db(env).select().from(invites).where(eq(invites.id, id)).limit(1)
  if (!row) throw notFound()
  const { workspaceId } = row
  if (workspaceId === null) throw notAccepted()
  return { ...row, workspaceId }
}

const waitingLinks = (workspaceId: string) =>
  and(
    eq(invites.forWorkspaceId, workspaceId),
    isNull(invites.acceptedAt),
    isNull(invites.revokedAt),
  )

export async function createTokenLink(
  env: Env,
  inviteId: string,
): Promise<{ invite: Invite; code: string }> {
  const accepted = await acceptedInvite(env, inviteId)
  const { row, code } = await newRow(accepted, accepted.workspaceId)
  const d = db(env)
  await d.batch([
    d.update(invites).set({ revokedAt: Date.now() }).where(waitingLinks(accepted.workspaceId)),
    d.insert(invites).values(row),
  ])
  return { invite: toInvite(row, await isPaused(env, accepted.workspaceId)), code }
}

export async function pauseSpace(env: Env, inviteId: string, paused: boolean): Promise<void> {
  const { workspaceId } = await acceptedInvite(env, inviteId)
  await db(env)
    .update(workspaces)
    .set({ pausedAt: paused ? Date.now() : null })
    .where(and(eq(workspaces.id, workspaceId), ne(workspaces.id, HOST_WORKSPACE)))
}

export async function listInvites(env: Env): Promise<Invite[]> {
  const rows = await db(env)
    .select({ invite: invites, pausedAt: workspaces.pausedAt })
    .from(invites)
    .leftJoin(
      workspaces,
      or(eq(workspaces.id, invites.workspaceId), eq(workspaces.id, invites.forWorkspaceId)),
    )
    .orderBy(invites.createdAt)
  return rows.map(({ invite, pausedAt }) => toInvite(invite, pausedAt !== null))
}

export async function revokeInvite(
  env: Env,
  id: string,
): Promise<{ wasAccepted: boolean; endedTokens: number }> {
  const d = db(env)
  const revokedAt = Date.now()
  const space = d.select({ id: invites.workspaceId }).from(invites).where(eq(invites.id, id))
  const [, , ended, rows] = await d.batch([
    d
      .update(invites)
      .set({ revokedAt })
      .where(and(eq(invites.id, id), isNull(invites.revokedAt))),
    // Otherwise a token link that is still out there would open the space again.
    d
      .update(invites)
      .set({ revokedAt })
      .where(
        and(
          inArray(invites.forWorkspaceId, space),
          isNull(invites.acceptedAt),
          isNull(invites.revokedAt),
        ),
      ),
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
): Promise<{ name: string; expiresAt: number; tokenLink: boolean } | null> {
  const rows = await db(env)
    .select({
      name: invites.name,
      expiresAt: invites.expiresAt,
      forWorkspaceId: invites.forWorkspaceId,
    })
    .from(invites)
    .where(waiting(await sha256Hex(code), Date.now()))
    .limit(1)
  const row = rows[0]
  if (!row) return null
  return { name: row.name, expiresAt: row.expiresAt, tokenLink: row.forWorkspaceId !== null }
}

// D1 runs a batch as one transaction. The rest finds a row only if the first update spent the invite.
export async function acceptInvite(
  env: Env,
  code: string,
): Promise<{ email: string; token: string; tokenLink: boolean } | null> {
  const d = db(env)
  const now = Date.now()
  const newWorkspaceId = newId()
  const tokenId = newId()
  const token = newSpaceToken()
  const tokenHash = await sha256Hex(token)
  const spentHere = eq(invites.tokenId, tokenId)
  const renewed = d
    .select({ id: invites.forWorkspaceId })
    .from(invites)
    .where(and(spentHere, isNotNull(invites.forWorkspaceId)))

  const [spent] = await d.batch([
    d
      .update(invites)
      .set({
        acceptedAt: now,
        tokenId,
        workspaceId: sql`coalesce(${invites.forWorkspaceId}, ${newWorkspaceId})`,
      })
      .where(waiting(await sha256Hex(code), now))
      .returning({ email: invites.email, forWorkspaceId: invites.forWorkspaceId }),
    d
      .update(tokens)
      .set({ revokedAt: now })
      .where(
        and(
          inArray(tokens.workspaceId, renewed),
          ne(tokens.workspaceId, HOST_WORKSPACE),
          isNull(tokens.revokedAt),
        ),
      ),
    d.insert(workspaces).select(
      d
        .select({
          id: sql<string>`${newWorkspaceId}`.as('id'),
          name: invites.name,
          createdAt: sql<number>`${now}`.as('created_at'),
          ownerEmail: invites.email,
          pausedAt: sql<null>`null`.as('paused_at'),
        })
        .from(invites)
        .where(and(spentHere, isNull(invites.forWorkspaceId))),
    ),
    d.insert(tokens).select(
      d
        .select({
          id: sql<string>`${tokenId}`.as('id'),
          workspaceId: sql<string>`${invites.workspaceId}`.as('workspace_id'),
          ownerName: invites.name,
          hash: sql<string>`${tokenHash}`.as('hash'),
          createdAt: sql<number>`${now}`.as('created_at'),
          revokedAt: sql<null>`null`.as('revoked_at'),
        })
        .from(invites)
        .where(spentHere),
    ),
  ])
  const [invite] = spent
  return invite ? { email: invite.email, token, tokenLink: invite.forWorkspaceId !== null } : null
}
