import { describe, expect, it } from 'vitest'
import { cardOrigin, placeCard } from '../src/place'

const card = { width: 300, height: 160 }
const viewport = { width: 1280, height: 800 }

describe('placeCard', () => {
  it('opens just right of the pin, level with it', () => {
    expect(placeCard({ x: 450, y: 340 }, card, viewport)).toEqual({
      x: 450 + 28 + 12,
      y: 340 - 28,
      side: 'right',
    })
  })

  it('flips to the left of the pin near the right edge', () => {
    expect(placeCard({ x: 1100, y: 340 }, card, viewport)).toEqual({
      x: 1100 - 12 - 300,
      y: 312,
      side: 'left',
    })
  })

  it('stays inside the top and bottom of the window', () => {
    expect(placeCard({ x: 450, y: 780 }, card, viewport).y).toBe(800 - 8 - 160)
    expect(placeCard({ x: 450, y: 20 }, card, viewport).y).toBe(8)
  })

  const narrow = { width: 500, height: 800 }

  it('goes under the pin when neither side has room, or above it near the bottom', () => {
    expect(placeCard({ x: 240, y: 340 }, card, narrow)).toEqual({ x: 192, y: 352, side: 'below' })
    expect(placeCard({ x: 240, y: 700 }, card, narrow)).toEqual({
      x: 192,
      y: 700 - 28 - 12 - 160,
      side: 'above',
    })
  })

  it('stays in the window when it fits nowhere around the pin', () => {
    const small = { width: 500, height: 300 }
    expect(placeCard({ x: 240, y: 170 }, card, small)).toEqual({ x: 192, y: 132, side: 'below' })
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
