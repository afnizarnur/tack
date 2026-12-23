import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { type Values, valuesFor } from '../../tokens/test/css'
import { PERSON_COLORS } from '../src/people'
import * as metrics from '../src/ui/metrics'

const UI = join(import.meta.dirname, '..', 'src', 'ui')
const css = readFileSync(join(UI, 'styles.css'), 'utf8')

function block(source: string, start: number): string {
  const open = source.indexOf('{', start)
  let depth = 0
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++
    if (source[i] === '}' && --depth === 0) return source.slice(open + 1, i)
  }
  throw new Error('unbalanced block')
}

function props(source: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const match of source.matchAll(/(--tack-[\w-]+)\s*:\s*([^;]+);/g)) {
    out[match[1]] = match[2].replace(/\s+/g, ' ').trim()
  }
  return out
}

const NEUTRAL_VIEWER = { '--tack-me': 'var(--tack-me-neutral)' }
const read = (path: string) => readFileSync(join(UI, path), 'utf8')
const tokens = `${read('derived.css')}\n${read('../../../tokens/generated/tokens.css')}`
const app = props(block(css, css.search(/^\s*\.app \{/m)))
const light: Values = { ...valuesFor(tokens, 'ink', 'light'), ...app }
const dark: Values = { ...valuesFor(tokens, 'ink', 'dark'), ...app }

type Rgba = [number, number, number, number]

function resolve(theme: Record<string, string>, value: string): string {
  let out = value
  for (let i = 0; i < 10 && out.includes('var('); i++) {
    out = out.replace(/var\((--tack-[\w-]+)(?:,[^)]*)?\)/g, (_, name: string) => {
      const found = theme[name]
      if (found === undefined) throw new Error(`unknown token ${name}`)
      return found
    })
  }
  return out
}

function parse(value: string): Rgba {
  const hex = /^#([0-9a-f]{3,8})$/i.exec(value)
  if (hex) {
    const full = hex[1].length < 6 ? hex[1].replace(/./g, '$&$&') : hex[1]
    const [r, g, b, a = 255] = (full.match(/../g) ?? []).map((part) => Number.parseInt(part, 16))
    return [r, g, b, a / 255]
  }
  const rgba = /^rgba?\(([^)]+)\)$/.exec(value)
  if (rgba) {
    const [r, g, b, a = '1'] = rgba[1].split(',').map((part) => part.trim())
    return [Number(r), Number(g), Number(b), Number(a)]
  }
  throw new Error(`not a colour: ${value}`)
}

function colour(theme: Record<string, string>, token: string): Rgba {
  return parse(resolve(theme, `var(${token})`))
}

function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top[3]
  return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1) as Rgba
}

function luminance([r, g, b]: Rgba): number {
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function contrast(a: Rgba, b: Rgba): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

function ratio(theme: Record<string, string>, fg: string, ...layers: string[]): number {
  const base = colour(theme, layers[0])
  const bg = layers.slice(1).reduce((acc, token) => over(colour(theme, token), acc), base)
  return contrast(over(colour(theme, fg), bg), bg)
}

const TEXT = 4.5
const GRAPHIC = 3

const pairs: [fg: string, layers: string[], min: number][] = [
  ...['--tack-text-1', '--tack-text-2', '--tack-text-3'].flatMap((fg) =>
    [
      ['--tack-surface'],
      ['--tack-surface-2'],
      ['--tack-surface', '--tack-hover'],
      ['--tack-raised'],
    ].map((layers) => [fg, layers, TEXT] as [string, string[], number]),
  ),
  ['--tack-text-2', ['--tack-surface', '--tack-press'], TEXT],
  ['--tack-text-1', ['--tack-surface', '--tack-segment-on'], TEXT],
  ['--tack-danger', ['--tack-surface'], TEXT],
  ['--tack-accent-text', ['--tack-accent'], TEXT],
  ['--tack-google-text', ['--tack-google'], TEXT],
  ['--tack-accent-text', ['--tack-accent-hover'], TEXT],
  ['--tack-tool-text', ['--tack-tool'], TEXT],
  ['--tack-tool-text-1', ['--tack-tool'], TEXT],
  ['--tack-tool-text-1', ['--tack-tool', '--tack-tool-hover'], TEXT],
  ['--tack-tool-on-text', ['--tack-tool-on'], TEXT],
  ['--tack-tool-text-1', ['--tack-tool', '--tack-tool-key'], TEXT],
  ['--tack-tip-text', ['--tack-tip'], TEXT],
  ['--tack-tip-text', ['--tack-tip', '--tack-tip-key'], TEXT],
  ['--tack-agent-text', ['--tack-agent'], TEXT],
  ['--tack-cluster-text', ['--tack-cluster'], TEXT],
  ['--tack-badge-text', ['--tack-badge'], GRAPHIC],
  ['--tack-unread', ['--tack-surface'], GRAPHIC],
  ['--tack-me-neutral', ['--tack-surface'], GRAPHIC],
  ['--tack-focus', ['--tack-surface'], GRAPHIC],
  ['--tack-text-2', ['--tack-surface'], GRAPHIC],
  ...PERSON_COLORS.map(
    (_, i) => ['--tack-avatar-text', [`--tack-person-${i}`], TEXT] as [string, string[], number],
  ),
]

describe('the stylesheet', () => {
  it('agrees with every size the code relies on', () => {
    const inCss: Record<string, string> = {
      CARD_WIDTH: '--tack-card-width',
      COMPOSER_WIDTH: '--tack-composer-width',
      LIST_WIDTH: '--tack-list-width',
      LIST_INSET: '--tack-list-inset',
      PIN_SIZE: '--tack-pin-size',
      LABEL_ROOM: '--tack-label-room',
      HIT_SIZE: '--tack-hit',
    }
    const logicOnly = [
      'PHONE_BELOW',
      'CLUSTER_RADIUS',
      'TIP_GAP',
      'TIP_EDGE',
      'TAP_SLOP',
      'SHEET_CLEARANCE',
    ]
    const values: Record<string, number> = { ...metrics }
    expect(Object.keys(values).sort()).toEqual([...Object.keys(inCss), ...logicOnly].sort())
    for (const [name, prop] of Object.entries(inCss)) {
      expect(light[prop], prop).toBe(`${values[name]}px`)
      expect(dark[prop], prop).toBe(light[prop])
    }
  })

  it('draws avatars from the same eight person colours as the code', () => {
    PERSON_COLORS.forEach((hex, i) => {
      expect(light[`--tack-person-${i}`]?.toLowerCase()).toBe(hex.toLowerCase())
    })
    expect(light[`--tack-person-${PERSON_COLORS.length}`]).toBeUndefined()
  })

  for (const [name, theme] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    it(`meets contrast for every text and icon pair in ${name}`, () => {
      const viewers = PERSON_COLORS.map((_, i) => ({ '--tack-me': `var(--tack-person-${i})` }))
      const meCases = [NEUTRAL_VIEWER, ...viewers].map((me) => ({ ...theme, ...me }))
      const failures = meCases.flatMap((withMe) =>
        pairs.flatMap(([fg, layers, min]) => {
          const value = ratio(withMe, fg, ...layers)
          return value >= min
            ? []
            : [
                `${fg} on ${layers.join(' + ')} (${withMe['--tack-me']}): ${value.toFixed(2)} < ${min}`,
              ]
        }),
      )
      expect([...new Set(failures)]).toEqual([])
    })
  }

  it('turns movement off under reduced motion and leaves fades', () => {
    const at = css.indexOf('@media (prefers-reduced-motion: reduce)')
    expect(at).toBeGreaterThan(-1)
    const reduced = props(block(css, at))
    expect(reduced).toMatchObject({
      '--tack-move': '0ms',
      '--tack-press-scale': '1',
      '--tack-enter-scale': '1',
      '--tack-enter-shift': '0px',
      '--tack-list-shift': '0px',
      '--tack-sheet-shift': '0px',
      '--tack-pop-scale': '1',
    })
    const neutral = new Set(Object.keys(reduced))
    for (const match of css.matchAll(/@keyframes\s+([\w-]+)/g)) {
      const frames = block(css, match.index ?? 0)
      for (const transform of frames.matchAll(/transform:\s*([^;]+);/g)) {
        const used = [...transform[1].matchAll(/var\((--tack-[\w-]+)\)/g)].map((m) => m[1])
        expect(used.length, match[1]).toBeGreaterThan(0)
        for (const token of used) expect(neutral.has(token), `${match[1]} ${token}`).toBe(true)
      }
    }
    for (const transition of css.matchAll(/transition:([^;]+);/g)) {
      for (const part of transition[1].split(',')) {
        if (part.includes('transform')) expect(part).toContain('var(--tack-move)')
      }
    }
  })

  it('keeps every visual value out of the components', () => {
    const files = readdirSync(UI).filter((file) => file.endsWith('.tsx'))
    expect(files.length).toBeGreaterThan(5)
    for (const file of files) {
      const source = readFileSync(join(UI, file), 'utf8')
      expect(source, file).not.toMatch(/#[0-9a-f]{3,8}\b(?!\])/i)
      expect(source, file).not.toMatch(/\brgba?\(/)
      expect(source, file).not.toMatch(/\b\d+(\.\d+)?(px|rem|em)\b/)
      expect(source, file).not.toMatch(/style=\{\{\s*(color|background|font|margin|padding)/)
    }
  })

  it('uses only the regular and medium weight tokens', () => {
    expect(light['--tack-weight-regular']).toBe('400')
    expect(light['--tack-weight-medium']).toBe('500')
    expect(
      Object.keys(light)
        .filter((name) => name.startsWith('--tack-weight-'))
        .sort(),
    ).toEqual(['--tack-weight-medium', '--tack-weight-regular'])
    const weights = [...css.matchAll(/font-weight:\s*([^;]+);/g)].map((m) => m[1].trim())
    expect(weights.length).toBeGreaterThan(10)
    for (const weight of weights) {
      expect(['var(--tack-weight-regular)', 'var(--tack-weight-medium)']).toContain(weight)
    }
  })

  it('gives every color-mix() a plain fallback just before it in the same rule', () => {
    const bodies = [...css.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1])
    let mixes = 0
    for (const body of bodies) {
      const declarations = body
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split(';')
        .map((d) => d.trim())
        .filter(Boolean)
      declarations.forEach((declaration, i) => {
        if (!declaration.includes('color-mix(')) return
        mixes++
        const property = declaration.split(':')[0].trim()
        const before = declarations[i - 1] ?? ''
        expect(before.split(':')[0].trim(), declaration).toBe(property)
        expect(before, declaration).not.toContain('color-mix(')
      })
    }
    expect(mixes).toBeGreaterThanOrEqual(4)
  })

  it('draws an avatar with no person colour on the ink surface with its own text colour', () => {
    const base = block(css, css.search(/^\.avatar \{/m))
    expect(props(base)['--tack-avatar-color']).toBeUndefined()
    expect(base).toContain('background: var(--tack-avatar-color, var(--tack-cluster));')
    const neutral = block(css, css.indexOf('.avatar:not([data-color]) {'))
    expect(neutral).toContain('color: var(--tack-cluster-text);')
    for (const theme of [light, dark]) {
      expect(ratio(theme, '--tack-cluster-text', '--tack-cluster')).toBeGreaterThanOrEqual(TEXT)
    }
  })
})

describe('touch hit areas', () => {
  const coarse = [...css.matchAll(/@media \(pointer: coarse\)/g)]
    .map((m) => block(css, m.index ?? 0))
    .join('\n')

  it('gives every touch target a hit area of the shared size', () => {
    expect(light['--tack-hit']).toBe(`${metrics.HIT_SIZE}px`)
    const rule = block(coarse, coarse.indexOf('.bar button::after'))
    expect(rule).toContain('width: max(100%, var(--tack-hit));')
    expect(rule).toContain('height: max(100%, var(--tack-hit));')
    const selectors = coarse.slice(
      coarse.indexOf('.bar button::after'),
      coarse.indexOf('{', coarse.indexOf('.bar button::after')),
    )
    for (const target of ['.bar button', '.pin', '.send', '.chip', '.tool-btn', 'button.icon']) {
      expect(selectors, target).toContain(`${target}::after`)
    }
  })

  it('spaces neighbouring targets so their hit areas do not overlap', () => {
    for (const [group, control] of [
      ['.bar', '--tack-control-lg'],
      ['.head-actions', '--tack-control-md'],
      ['.comment-tools', '--tack-control-sm'],
    ]) {
      const rule = block(coarse, coarse.indexOf(`${group} {`))
      expect(rule, group).toContain(`gap: calc(var(--tack-hit) - var(${control}));`)
    }
  })

  it('sets field text to 16 px on touch so the page never zooms', () => {
    expect(light['--tack-text-field-touch']).toBe('16px')
    expect(props(block(coarse, coarse.indexOf(':host')))['--tack-text-field']).toBe(
      'var(--tack-text-field-touch)',
    )
    expect(block(css, css.search(/^\.field \{/m))).toContain('font-size: var(--tack-text-field);')
  })
})

describe('printing', () => {
  it('hides the whole widget with a print rule that outranks the host reset', () => {
    const at = css.indexOf('@media print')
    expect(at).toBeGreaterThan(-1)
    const print = block(css, at)
    const rule = block(print, print.indexOf(':host')).replace(/\/\*[\s\S]*?\*\//g, '')
    expect(rule.replace(/\s+/g, ' ').trim()).toBe('display: none !important;')
  })
})
