import { and, eq, isNull } from 'drizzle-orm'
import { db } from '../db/client'
import { tokens } from '../db/schema'
import type { Env } from '../env'
import { invalidInput } from '../lib/errors'
import { newId, newToken, sha256Hex } from '../lib/ids'

const TOKEN_PREFIX = /^(tack|stet)_/

export type VerifiedToken = { tokenId: string; ownerName: string }

export async function createToken(
  env: Env,
  ownerName: string,
): Promise<{ id: string; token: string }> {
  const owner = ownerName.trim()
  if (owner.length < 1 || owner.length > 60) throw invalidInput()
  const id = newId()
  const token = newToken()
  await db(env)
    .insert(tokens)
    .values({
      id,
      workspaceId: 'default',
      ownerName: owner,
      hash: await sha256Hex(token),
      createdAt: Date.now(),
    })
  return { id, token }
}

export async function revokeToken(env: Env, id: string): Promise<void> {
  await db(env)
    .update(tokens)
    .set({ revokedAt: Date.now() })
    .where(and(eq(tokens.id, id), isNull(tokens.revokedAt)))
}

export async function verifyToken(env: Env, bearer: string): Promise<VerifiedToken | null> {
  const match = /^bearer +(\S+)$/i.exec(bearer.trim())
  const presented = match?.[1]
  if (!presented || !TOKEN_PREFIX.test(presented)) return null
  const rows = await db(env)
    .select()
    .from(tokens)
    .where(and(eq(tokens.hash, await sha256Hex(presented)), isNull(tokens.revokedAt)))
    .limit(1)
  const row = rows[0]
  return row ? { tokenId: row.id, ownerName: row.ownerName } : null
}
