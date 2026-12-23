import type { ThreadSummary } from '@tack/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { needsRefresh, spotAt, spotPoint } from '../src/spot'

beforeEach(() => {
  vi.spyOn(document.documentElement, 'scrollWidth', 'get').mockReturnValue(1000)
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(2000)
  vi.spyOn(window, 'scrollX', 'get').mockReturnValue(0)
  vi.spyOn(window, 'scrollY', 'get').mockReturnValue(300)
})

afterEach(() => vi.restoreAllMocks())

describe('spots', () => {
  it('saves the place on the page, not in the window', () => {
    expect(spotAt(250, 100)).toEqual({ x: 0.25, y: 400 })
    expect(spotPoint({ x: 0.25, y: 400 })).toEqual({ x: 250, y: 100 })
  })

  it('stays inside what the API accepts', () => {
    expect(spotAt(-40, -900)).toEqual({ x: 0, y: 0 })
    expect(spotAt(5000, 100).x).toBe(1)
  })

  it('keeps the whole pin on a page that got shorter', () => {
    expect(spotPoint({ x: 1, y: 9000 })).toEqual({ x: 1000 - 32, y: 2000 - 300 })
    expect(spotPoint({ x: 0, y: 0 })).toEqual({ x: 0, y: 32 - 300 })
  })
})

describe('needsRefresh', () => {
  const thread = (spot?: { x: number; y: number }) =>
    ({ size: 'desktop', anchor: { spot } }) as ThreadSummary

  it('asks for a first spot at any width', () => {
    expect(needsRefresh(thread(), { x: 0, y: 0 }, 390)).toBe(true)
  })

  it('asks again only when the pin clearly moved at the same screen size', () => {
    const saved = thread({ x: 0.5, y: 100 })
    expect(needsRefresh(saved, { x: 0.5, y: 124 }, 1280)).toBe(false)
    expect(needsRefresh(saved, { x: 0.5, y: 125 }, 1280)).toBe(true)
    expect(needsRefresh(saved, { x: 0.53, y: 100 }, 1280)).toBe(true)
    expect(needsRefresh(saved, { x: 0.5, y: 900 }, 390)).toBe(false)
  })
})
