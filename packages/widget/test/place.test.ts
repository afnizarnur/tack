import { describe, expect, it } from 'vitest'
import { cardOrigin, placeCard } from '../src/place'

const card = { width: 300, height: 160 }
const viewport = { width: 1280, height: 800 }

describe('placeCard', () => {
  it('goes to the right of the element, top aligned with the click point', () => {
    const element = { left: 400, top: 300, width: 200, height: 100 }
    expect(placeCard(element, { x: 450, y: 340 }, card, viewport)).toEqual({
      x: 612,
      y: 340,
      side: 'right',
    })
  })

  it('keeps clear of a marker that pokes past the right edge', () => {
    const element = { left: 400, top: 300, width: 200, height: 100 }
    expect(placeCard(element, { x: 590, y: 340 }, card, viewport).x).toBe(590 + 32 + 12)
  })

  it('goes to the left when the right side has no room', () => {
    const element = { left: 1000, top: 300, width: 260, height: 100 }
    expect(placeCard(element, { x: 1100, y: 340 }, card, viewport)).toEqual({
      x: 688,
      y: 340,
      side: 'left',
    })
  })

  it('goes below when neither side has room', () => {
    const element = { left: 100, top: 100, width: 1080, height: 200 }
    expect(placeCard(element, { x: 500, y: 150 }, card, viewport)).toEqual({
      x: 500,
      y: 312,
      side: 'below',
    })
  })

  it('goes above when there is no room below', () => {
    const element = { left: 100, top: 500, width: 1080, height: 250 }
    expect(placeCard(element, { x: 500, y: 600 }, card, viewport)).toEqual({
      x: 500,
      y: 500 - 12 - 160,
      side: 'above',
    })
  })

  it('falls back to beside the click point, clamped, when nothing fits', () => {
    const element = { left: 0, top: 0, width: 1280, height: 800 }
    expect(placeCard(element, { x: 600, y: 400 }, card, viewport)).toEqual({
      x: 640,
      y: 368,
      side: 'point',
    })
    expect(placeCard(element, { x: 1200, y: 790 }, card, viewport)).toEqual({
      x: 892,
      y: 632,
      side: 'point',
    })
  })

  it('clamps the side placements into the viewport', () => {
    const element = { left: 400, top: 600, width: 200, height: 190 }
    expect(placeCard(element, { x: 450, y: 780 }, card, viewport)).toEqual({
      x: 612,
      y: 800 - 8 - 160,
      side: 'right',
    })
    const wide = { left: 0, top: 100, width: 1280, height: 100 }
    expect(placeCard(wide, { x: 1270, y: 150 }, card, viewport)).toEqual({
      x: 1280 - 8 - 300,
      y: 212,
      side: 'below',
    })
  })

  it('fits a phone viewport', () => {
    const phone = { width: 390, height: 844 }
    const element = { left: 16, top: 200, width: 358, height: 120 }
    const placed = placeCard(element, { x: 200, y: 260 }, card, phone)
    expect(placed.side).toBe('below')
    expect(placed.x).toBeGreaterThanOrEqual(8)
    expect(placed.x + card.width).toBeLessThanOrEqual(382)
  })
})

describe('cardOrigin', () => {
  it('opens from the corner nearest the pin', () => {
    const point = { x: 450, y: 340 }
    expect(cardOrigin({ x: 612, y: 340, side: 'right' }, point)).toBe('0 0')
    expect(cardOrigin({ x: 100, y: 340, side: 'left' }, point)).toBe('100% 0')
    expect(cardOrigin({ x: 400, y: 400, side: 'below' }, point)).toBe('50px 0')
    expect(cardOrigin({ x: 400, y: 100, side: 'above' }, point)).toBe('50px 100%')
  })
})
