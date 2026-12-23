import type { ThreadSummary } from '@tack/shared'

export type Look = 'landed' | 'placed' | 'pinged'

export function createArrivals() {
  let known: Map<string, number> | null = null
  const looks = new Map<string, Look>()

  function lookOf(
    thread: ThreadSummary,
    before: number | undefined,
    myId: string | null,
    unread: (thread: ThreadSummary) => boolean,
  ): Look | null {
    if (before === undefined) return thread.createdBy.id === myId ? 'placed' : 'landed'
    return thread.lastActivityAt > before && unread(thread) ? 'pinged' : null
  }

  return {
    update(
      threads: ThreadSummary[],
      myId: string | null,
      unread: (thread: ThreadSummary) => boolean,
    ) {
      for (const thread of known ? threads : []) {
        const look = lookOf(thread, known?.get(thread.id), myId, unread)
        if (look) looks.set(thread.id, look)
      }
      known = new Map(threads.map((thread) => [thread.id, thread.lastActivityAt]))
    },
    look: (id: string): Look | null => looks.get(id) ?? null,
    done(id: string) {
      looks.delete(id)
    },
  }
}
