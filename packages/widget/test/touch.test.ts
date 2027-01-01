import { describe, expect, it } from 'vitest'
import { scrollAboveSheet, sheetRoom, sheetStops, sheetTarget } from '../src/layout'
import { isTap, TAP_MS } from '../src/touch'
import { TAP_SLOP } from '../src/ui/metrics'

const at = (x: number, y: number, t: number) => ({ x, y, t })

describe('isTap', () => {
  it('is a tap when the finger lifts close by, soon, with no scroll', () => {
    expect(isTap(at(100, 100, 0), at(100, 100, 80), false)).toBe(true)
    expect(isTap(at(100, 100, 0), at(106, 108, 200), false)).toBe(true)
    expect(isTap(at(100, 100, 0), at(100 + TAP_SLOP, 100, TAP_MS), false)).toBe(true)
  })

  it('is a scroll when the finger moved more than the slop', () => {
    expect(isTap(at(100, 100, 0), at(100, 100 + TAP_SLOP + 1, 50), false)).toBe(false)
    expect(isTap(at(100, 100, 0), at(108, 108, 50), false)).toBe(false)
  })

  it('is not a tap when held too long or when the page scrolled in between', () => {
    expect(isTap(at(100, 100, 0), at(100, 100, TAP_MS + 1), false)).toBe(false)
    expect(isTap(at(100, 100, 0), at(100, 100, 40), true)).toBe(false)
  })

  it('uses the 10 px and 500 ms limits', () => {
    expect(TAP_SLOP).toBe(10)
    expect(TAP_MS).toBe(500)
  })
})

describe('sheetRoom', () => {
  it('falls back to the layout viewport without a visual viewport', () => {
    expect(sheetRoom(844, null)).toEqual({ inset: 0, room: 844 })
    expect(sheetRoom(844, { height: 0, offsetTop: 0 })).toEqual({ inset: 0, room: 844 })
  })

  it('lifts the sheet by the height the keyboard covers', () => {
    expect(sheetRoom(844, { height: 844, offsetTop: 0 })).toEqual({ inset: 0, room: 844 })
    expect(sheetRoom(844, { height: 500, offsetTop: 0 })).toEqual({ inset: 344, room: 500 })
  })

  it('accounts for a visual viewport scrolled down inside the layout viewport', () => {
    expect(sheetRoom(844, { height: 500, offsetTop: 200 })).toEqual({ inset: 144, room: 500 })
    expect(sheetRoom(844, { height: 500, offsetTop: 400 })).toEqual({ inset: 0, room: 444 })
  })

  it('rounds to whole pixels and never goes negative', () => {
    expect(sheetRoom(844, { height: 499.6, offsetTop: 0.2 })).toEqual({ inset: 344, room: 500 })
    expect(sheetRoom(800, { height: 900, offsetTop: 0 })).toEqual({ inset: 0, room: 800 })
  })
})

describe('sheetRoom under pinch zoom', () => {
  it('treats a zoomed visual viewport as no keyboard', () => {
    expect(sheetRoom(844, { height: 400, offsetTop: 100, scale: 2 })).toEqual({
      inset: 0,
      room: 844,
    })
    expect(sheetRoom(844, { height: 500, offsetTop: 0, scale: 1.005 })).toEqual({
      inset: 344,
      room: 500,
    })
  })
})

describe('scrollAboveSheet', () => {
  it('leaves an element that already sits above the sheet', () => {
    expect(scrollAboveSheet({ top: 100, bottom: 200 }, 500, 12)).toBe(0)
  })

  it('scrolls down just enough to clear the sheet', () => {
    expect(scrollAboveSheet({ top: 450, bottom: 550 }, 500, 12)).toBe(62)
  })

  it('scrolls up when the element is above the viewport', () => {
    expect(scrollAboveSheet({ top: -80, bottom: 20 }, 500, 12)).toBe(-92)
  })

  it('aligns the top of an element taller than the room above the sheet', () => {
    expect(scrollAboveSheet({ top: 300, bottom: 1200 }, 500, 12)).toBe(288)
  })
})

describe('sheetStops', () => {
  it('leaves the page in view at half, and a bit of it when tall', () => {
    expect(sheetStops(664, false)).toEqual({ half: 365, tall: 624 })
  })

  it('keeps room for a comment on a low screen', () => {
    expect(sheetStops(540, false)).toEqual({ half: 320, tall: 500 })
    expect(sheetStops(320, false)).toEqual({ half: 280, tall: 280 })
  })

  it('uses all the room above the keyboard at either height', () => {
    expect(sheetStops(360, true)).toEqual({ half: 348, tall: 348 })
  })
})

describe('sheetTarget', () => {
  const at = (height: number, velocity = 0, low = 365) =>
    sheetTarget({ height, velocity, low, tall: 624 })

  it('goes to the nearest height when let go slowly', () => {
    expect(at(600)).toBe('tall')
    expect(at(400)).toBe('half')
    expect(at(300)).toBe('half')
    expect(at(100)).toBe('closed')
  })

  it('follows a flick', () => {
    expect(at(400, -1)).toBe('tall')
    expect(at(580, 1)).toBe('half')
    expect(at(330, 1.5)).toBe('closed')
  })

  it('measures a short thread by its own height', () => {
    expect(at(150, 0, 200)).toBe('half')
    expect(at(90, 0, 200)).toBe('closed')
  })

  it('never goes tall with one height', () => {
    expect(sheetTarget({ height: 200, velocity: -3, low: 200, tall: null })).toBe('half')
    expect(sheetTarget({ height: 80, velocity: 0, low: 200, tall: null })).toBe('closed')
  })
})
