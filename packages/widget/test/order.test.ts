import { describe, expect, it } from 'vitest'
import { stepFrom } from '../src/order'

const points = [
  { id: 'low', x: 10, y: 900 },
  { id: 'right', x: 300, y: 100 },
  { id: 'left', x: 20, y: 100 },
]

describe('stepFrom', () => {
  it('goes down the page, left to right, and wraps both ways', () => {
    expect(stepFrom(points, 'left', 1)).toBe('right')
    expect(stepFrom(points, 'right', 1)).toBe('low')
    expect(stepFrom(points, 'low', 1)).toBe('left')
    expect(stepFrom(points, 'left', -1)).toBe('low')
  })

  it('goes nowhere with one comment or from one that is not on the page', () => {
    expect(stepFrom([points[0]], 'low', 1)).toBeNull()
    expect(stepFrom(points, 'other', 1)).toBeNull()
  })
})
