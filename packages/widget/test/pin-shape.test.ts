import { h, render } from 'preact'
import { describe, expect, it } from 'vitest'
import type { Pin } from '../src/theme'
import { PinShape } from '../src/ui/PinShape'
import { PIN_PATHS, PIN_TAIL } from '../src/ui/pin-shape'

const pins = Object.keys(PIN_PATHS) as Pin[]

function lowestPoint(path: string): number {
  let y = 0
  let lowest = 0
  for (const [, command, rest] of path.matchAll(/([MHVLAZ])([^MHVLAZ]*)/g)) {
    const n = rest.trim().split(/\s+/).map(Number)
    if (command === 'M' || command === 'L') y = n[1]
    if (command === 'V') y = n[0]
    if (command === 'A') for (let i = 6; i < n.length; i += 7) y = n[i]
    lowest = Math.max(lowest, y)
  }
  return lowest
}

describe('pin shapes', () => {
  it('has one closed path for each pin choice', () => {
    expect(pins.sort()).toEqual(['speech', 'tag', 'teardrop', 'tile'])
    for (const pin of pins) expect(PIN_PATHS[pin]).toMatch(/^M.*Z$/)
  })

  it('knows how far each tail hangs below the body', () => {
    for (const pin of pins) {
      expect(Math.round((lowestPoint(PIN_PATHS[pin]) - 28) / 5) * 5, pin).toBe(PIN_TAIL[pin])
    }
  })

  it('draws every layer from the same path and clips with its own id', () => {
    const root = document.createElement('div')
    render(h('div', null, h(PinShape, { pin: 'tag' }), h(PinShape, { pin: 'tag' })), root)
    const paths = [...root.querySelectorAll('path')].map((path) => path.getAttribute('d'))
    expect(new Set(paths)).toEqual(new Set([PIN_PATHS.tag]))
    const ids = [...root.querySelectorAll('clipPath')].map((clip) => clip.id)
    expect(new Set(ids).size).toBe(2)
  })
})
