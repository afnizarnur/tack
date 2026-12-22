import { describe, expect, it } from 'vitest'
import { relativeTime } from '../src/time'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const now = new Date(2026, 11, 21, 12, 0, 0).getTime()

describe('relativeTime', () => {
  it('says now under a minute, and for a clock a little ahead', () => {
    expect(relativeTime(now, now)).toBe('now')
    expect(relativeTime(now - (MIN - 1), now)).toBe('now')
    expect(relativeTime(now + 5000, now)).toBe('now')
  })

  it('counts minutes under an hour', () => {
    expect(relativeTime(now - MIN, now)).toBe('1m ago')
    expect(relativeTime(now - 5 * MIN, now)).toBe('5m ago')
    expect(relativeTime(now - (HOUR - 1), now)).toBe('59m ago')
  })

  it('counts hours under a day', () => {
    expect(relativeTime(now - HOUR, now)).toBe('1h ago')
    expect(relativeTime(now - 2 * HOUR - 30 * MIN, now)).toBe('2h ago')
    expect(relativeTime(now - (DAY - 1), now)).toBe('23h ago')
  })

  it('counts days under seven days', () => {
    expect(relativeTime(now - DAY, now)).toBe('1d ago')
    expect(relativeTime(now - 3 * DAY, now)).toBe('3d ago')
    expect(relativeTime(now - (7 * DAY - 1), now)).toBe('6d ago')
  })

  it('shows a short date from seven days on', () => {
    expect(relativeTime(new Date(2026, 11, 14, 12, 0, 0).getTime(), now)).toBe('Dec 14')
    expect(relativeTime(new Date(2026, 0, 3, 9, 0, 0).getTime(), now)).toBe('Jan 3')
  })

  it('adds the year when it is not the current one', () => {
    expect(relativeTime(new Date(2025, 11, 21, 12, 0, 0).getTime(), now)).toBe('Dec 21, 2025')
    const newYear = new Date(2027, 0, 20, 12).getTime()
    expect(relativeTime(new Date(2026, 11, 30, 12).getTime(), newYear)).toBe('Dec 30, 2026')
  })
})
