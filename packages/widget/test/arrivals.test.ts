import type { ThreadSummary } from '@tack/shared'
import { describe, expect, it } from 'vitest'
import { createArrivals } from '../src/ui/arrivals'

const thread = (id: string, by = 'nico', at = 1) =>
  ({ id, createdBy: { id: by }, lastActivityAt: at }) as ThreadSummary
const none = () => false
const all = () => true

describe('arrivals', () => {
  it('leaves everything that was there at the start alone', () => {
    const arrivals = createArrivals()
    arrivals.update([thread('a')], 'me', all)
    expect(arrivals.look('a')).toBeNull()
  })

  it('lands a pin from someone else, and keeps your own still', () => {
    const arrivals = createArrivals()
    arrivals.update([], 'me', none)
    arrivals.update([thread('a'), thread('b', 'me')], 'me', all)
    expect(arrivals.look('a')).toBe('landed')
    expect(arrivals.look('b')).toBe('placed')
  })

  it('pings a pin once when a new reply makes it unread', () => {
    const arrivals = createArrivals()
    arrivals.update([thread('a')], 'me', none)
    arrivals.update([thread('a', 'nico', 2)], 'me', all)
    expect(arrivals.look('a')).toBe('pinged')
    arrivals.done('a')
    arrivals.update([thread('a', 'nico', 2)], 'me', all)
    expect(arrivals.look('a')).toBeNull()
  })

  it('does not ping when only the reader changed, or the reply is already read', () => {
    const arrivals = createArrivals()
    arrivals.update([thread('a'), thread('b')], null, none)
    arrivals.update([thread('a'), thread('b', 'nico', 2)], 'me', (t) => t.id === 'a')
    expect(arrivals.look('a')).toBeNull()
    expect(arrivals.look('b')).toBeNull()
  })
})
