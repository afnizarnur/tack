import { and, eq, gt, isNull, lt } from 'drizzle-orm'
import { db } from '../db/client'
import { adminLinks } from '../db/schema'
import type { Env } from '../env'
import { newId, newInviteCode, sha256Hex } from '../lib/ids'

export const ADMIN_LINK_MS = 15 * 60 * 1000

const CODE = /^[0-9a-f]{48}$/

/** Opens the admin page for whoever has it, so it goes only to the person who runs this Tack. */
export async function createAdminLink(env: Env): Promise<{ code: string; expiresAt: number }> {
  const code = newInviteCode()
  const now = Date.now()
  const expiresAt = now + ADMIN_LINK_MS
  const row = { id: newId(), codeHash: await sha256Hex(code), createdAt: now, expiresAt }
  const d = db(env)
  await d.batch([
    d.delete(adminLinks).where(lt(adminLinks.expiresAt, now)),
    d.insert(adminLinks).values(row),
  ])
  return { code, expiresAt }
}

const unused = async (code: string) =>
  and(
    eq(adminLinks.codeHash, await sha256Hex(code)),
    isNull(adminLinks.usedAt),
    gt(adminLinks.expiresAt, Date.now()),
  )

export async function isOpenAdminLink(env: Env, code: string): Promise<boolean> {
  if (!CODE.test(code)) return false
  const rows = await db(env)
    .select({ id: adminLinks.id })
    .from(adminLinks)
    .where(await unused(code))
    .limit(1)
  return rows.length > 0
}

export async function spendAdminLink(env: Env, code: string): Promise<boolean> {
  if (!CODE.test(code)) return false
  const rows = await db(env)
    .update(adminLinks)
    .set({ usedAt: Date.now() })
    .where(await unused(code))
    .returning({ id: adminLinks.id })
  return rows.length > 0
}
