import { describe, expect, it } from 'vitest'
import { accentCss, buttonFor, contrast, readAccent } from '../src/accent'

describe('readAccent', () => {
  it.each([
    ['blue', '#0b55e0'],
    [' RED ', '#cf1e0b'],
    ['#ABC', '#aabbcc'],
    ['#6b2fb3', '#6b2fb3'],
  ])('reads %j', (raw, hex) => {
    expect(readAccent(raw)).toBe(hex)
  })

  it.each(['', 'bleu', '#12', '#12345', '#1234567', 'rgb(1,2,3)', 'constructor', '#fff;x:1'])(
    'refuses %j',
    (raw) => {
      expect(readAccent(raw)).toBeNull()
    },
  )
})

describe('buttonFor', () => {
  // Steps of 51 cover the whole cube, with the greys where white and dark text are both close.
  const steps = [0, 51, 102, 119, 153, 204, 255].map((c) => c.toString(16).padStart(2, '0'))
  const all = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)))

  it.each(['light', 'dark'] as const)('has readable text on every colour, %s', (mode) => {
    const low = all.filter((hex) => {
      const { fill, text, hover } = buttonFor(hex, mode)
      return contrast(fill, text) < 4.5 || contrast(hover, text) < 4.5
    })
    expect(low).toEqual([])
  })

  it('turns a black button light on a dark page only', () => {
    expect(buttonFor('#17181a', 'light').fill).toBe('#17181a')
    expect(buttonFor('#17181a', 'dark').fill).toBe('#ececee')
    expect(buttonFor('#0b55e0', 'dark').fill).toBe('#0b55e0')
  })
})

describe('accentCss', () => {
  it('is empty without a colour, and covers both looks with one', () => {
    expect(accentCss(null)).toBe('')
    const css = accentCss('#ffc81f')
    expect(css.match(/--tack-accent:#ffc81f/g)).toHaveLength(3)
    expect(css).toContain('--tack-accent-text:#17181a')
    expect(css).toContain('prefers-color-scheme: dark')
  })
})
