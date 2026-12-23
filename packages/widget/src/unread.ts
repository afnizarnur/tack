import type { ThreadSummary } from '@tack/shared'

export function isUnread(
  t: ThreadSummary,
  seen: Record<string, number>,
  myId: string | null,
  openId: string | null,
): boolean {
  const latest = t.latestComment
  if (!latest || t.id === openId) return false
  if (myId !== null && latest.author.id === myId) return false
  const at = seen[t.id]
  return typeof at !== 'number' || at < latest.createdAt
}
