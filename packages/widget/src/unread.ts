import type { ThreadSummary } from '@tack/shared'

/** A seen time that means the reader marked the thread as unread. */
export const MARKED_UNREAD = 0

export function isUnread(
  t: ThreadSummary,
  seen: Record<string, number>,
  myId: string | null,
  openId: string | null,
): boolean {
  const latest = t.latestComment
  if (!latest || t.id === openId) return false
  const at = seen[t.id]
  if (at === MARKED_UNREAD) return true
  if (myId !== null && latest.author.id === myId) return false
  return typeof at !== 'number' || at < latest.createdAt
}
