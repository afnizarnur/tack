import type { ThreadSummary } from '@tack/shared'
import { describe, expect, it } from 'vitest'
import { isUnread } from '../src/unread'

const ann = { id: 'a1', name: 'Ann', isAgent: false, picture: null, signedIn: false, guest: false }
const ben = { id: 'b1', name: 'Ben', isAgent: false, picture: null, signedIn: false, guest: false }

function thread(latest: ThreadSummary['latestComment'], lastActivityAt = 100): ThreadSummary {
  return {
    id: 't1',
    lastActivityAt,
    latestComment: latest,
    firstComment: latest,
  } as ThreadSummary
}

const from = (author: typeof ann, createdAt: number) => ({ author, body: 'Hi', createdAt })

describe('isUnread', () => {
  it('is unread when someone else commented after the last visit, or before any visit', () => {
    expect(isUnread(thread(from(ben, 100)), { t1: 99 }, 'a1', null)).toBe(true)
    expect(isUnread(thread(from(ben, 100)), {}, 'a1', null)).toBe(true)
    expect(isUnread(thread(from(ben, 100)), {}, null, null)).toBe(true)
  })

  it('is read once seen, and while the thread is open', () => {
    expect(isUnread(thread(from(ben, 100)), { t1: 100 }, 'a1', null)).toBe(false)
    expect(isUnread(thread(from(ben, 100)), { t1: 50 }, 'a1', 't1')).toBe(false)
  })

  it('is read when the newest comment is my own', () => {
    expect(isUnread(thread(from(ann, 100)), {}, 'a1', null)).toBe(false)
  })

  it('ignores activity that is not a new comment', () => {
    expect(isUnread(thread(from(ben, 100), 900), { t1: 100 }, 'a1', null)).toBe(false)
  })

  it('is unread when marked by hand, also when the newest comment is my own', () => {
    expect(isUnread(thread(from(ben, 100)), { t1: 0 }, 'a1', null)).toBe(true)
    expect(isUnread(thread(from(ann, 100)), { t1: 0 }, 'a1', null)).toBe(true)
    expect(isUnread(thread(from(ann, 100)), { t1: 0 }, 'a1', 't1')).toBe(false)
  })

  it('is read when there is no comment to read', () => {
    expect(isUnread(thread(null), {}, 'a1', null)).toBe(false)
  })
})
