import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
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
  for (const match of source.matchAll(/(--stet-[\w-]+)\s*:\s*([^;]+);/g)) {
    out[match[1]] = match[2].replace(/\s+/g, ' ').trim()
  }
  return out
}

const NEUTRAL_VIEWER = { '--stet-me': 'var(--stet-me-neutral)' }
const app = (source: string) => props(block(source, source.search(/^\s*\.app \{/m)))
const light = { ...props(block(css, css.indexOf(':host'))), ...app(css) }
const darkMedia = [...css.matchAll(/@media \(prefers-color-scheme: dark\)/g)]
  .map((m) => block(css, m.index ?? 0))
  .join('\n')
const dark = {
  ...light,
  ...props(block(darkMedia, darkMedia.indexOf(':host'))),
  ...app(darkMedia),
}

type Rgba = [number, number, number, number]

function resolve(theme: Record<string, string>, value: string): string {
  let out = value
  for (let i = 0; i < 10 && out.includes('var('); i++) {
    out = out.replace(/var\((--stet-[\w-]+)(?:,[^)]*)?\)/g, (_, name: string) => {
      const found = theme[name]
      if (found === undefined) throw new Error(`unknown token ${name}`)
      return found
    })
  }
  return out
}

function parse(value: string): Rgba {
  const hex = /^#([0-9a-f]{6})$/i.exec(value)
  if (hex) {
    const n = Number.parseInt(hex[1], 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]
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
  ...['--stet-text-1', '--stet-text-2', '--stet-text-3'].flatMap((fg) =>
    [
      ['--stet-surface'],
      ['--stet-surface-2'],
      ['--stet-surface', '--stet-hover'],
      ['--stet-raised'],
    ].map((layers) => [fg, layers, TEXT] as [string, string[], number]),
  ),
  ['--stet-text-2', ['--stet-surface', '--stet-press'], TEXT],
  ['--stet-text-1', ['--stet-surface', '--stet-segment-on'], TEXT],
  ['--stet-danger', ['--stet-surface'], TEXT],
  ['--stet-inverse-text', ['--stet-inverse'], TEXT],
  ['--stet-inverse-text', ['--stet-inverse-hover'], TEXT],
  ['--stet-tool-text', ['--stet-tool'], TEXT],
  ['--stet-tool-text-1', ['--stet-tool'], TEXT],
  ['--stet-tool-text-1', ['--stet-tool', '--stet-tool-hover'], TEXT],
  ['--stet-tool-on-text', ['--stet-tool-on'], TEXT],
  ['--stet-tool-text-1', ['--stet-tool', '--stet-tool-key'], TEXT],
  ['--stet-tip-text', ['--stet-tip'], TEXT],
  ['--stet-tip-text', ['--stet-tip', '--stet-tip-key'], TEXT],
  ['--stet-agent-text', ['--stet-agent'], TEXT],
  ['--stet-cluster-text', ['--stet-cluster'], TEXT],
  ['--stet-badge-text', ['--stet-badge'], GRAPHIC],
  ['--stet-unread', ['--stet-surface'], GRAPHIC],
  ['--stet-me-neutral', ['--stet-surface'], GRAPHIC],
  ['--stet-focus', ['--stet-surface'], GRAPHIC],
  ['--stet-text-2', ['--stet-surface'], GRAPHIC],
  ...PERSON_COLORS.map(
    (_, i) => ['--stet-avatar-text', [`--stet-person-${i}`], TEXT] as [string, string[], number],
  ),
]

describe('the stylesheet', () => {
  it('agrees with every size the code relies on', () => {
    const inCss: Record<string, string> = {
      CARD_WIDTH: '--stet-card-width',
      COMPOSER_WIDTH: '--stet-composer-width',
      LIST_WIDTH: '--stet-list-width',
      LIST_INSET: '--stet-list-inset',
      PIN_SIZE: '--stet-pin-size',
      LABEL_ROOM: '--stet-label-room',
      HIT_SIZE: '--stet-hit',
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
      expect(light[`--stet-person-${i}`]?.toLowerCase()).toBe(hex.toLowerCase())
    })
    expect(light[`--stet-person-${PERSON_COLORS.length}`]).toBeUndefined()
  })

  for (const [name, theme] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    it(`meets contrast for every text and icon pair in ${name}`, () => {
      const viewers = PERSON_COLORS.map((_, i) => ({ '--stet-me': `var(--stet-person-${i})` }))
      const meCases = [NEUTRAL_VIEWER, ...viewers].map((me) => ({ ...theme, ...me }))
      const failures = meCases.flatMap((withMe) =>
        pairs.flatMap(([fg, layers, min]) => {
          const value = ratio(withMe, fg, ...layers)
          return value >= min
            ? []
            : [
                `${fg} on ${layers.join(' + ')} (${withMe['--stet-me']}): ${value.toFixed(2)} < ${min}`,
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
      '--stet-move': '0ms',
      '--stet-press-scale': '1',
      '--stet-enter-scale': '1',
      '--stet-enter-shift': '0px',
      '--stet-list-shift': '0px',
      '--stet-sheet-shift': '0px',
      '--stet-pop-scale': '1',
    })
    const neutral = new Set(Object.keys(reduced))
    for (const match of css.matchAll(/@keyframes\s+([\w-]+)/g)) {
      const frames = block(css, match.index ?? 0)
      for (const transform of frames.matchAll(/transform:\s*([^;]+);/g)) {
        const used = [...transform[1].matchAll(/var\((--stet-[\w-]+)\)/g)].map((m) => m[1])
        expect(used.length, match[1]).toBeGreaterThan(0)
        for (const token of used) expect(neutral.has(token), `${match[1]} ${token}`).toBe(true)
      }
    }
    for (const transition of css.matchAll(/transition:([^;]+);/g)) {
      for (const part of transition[1].split(',')) {
        if (part.includes('transform')) expect(part).toContain('var(--stet-move)')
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
    expect(light['--stet-weight-regular']).toBe('400')
    expect(light['--stet-weight-medium']).toBe('500')
    expect(
      Object.keys(light)
        .filter((name) => name.startsWith('--stet-weight-'))
        .sort(),
    ).toEqual(['--stet-weight-medium', '--stet-weight-regular'])
    const weights = [...css.matchAll(/font-weight:\s*([^;]+);/g)].map((m) => m[1].trim())
    expect(weights.length).toBeGreaterThan(10)
    for (const weight of weights) {
      expect(['var(--stet-weight-regular)', 'var(--stet-weight-medium)']).toContain(weight)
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
    expect(props(base)['--stet-avatar-color']).toBeUndefined()
    expect(base).toContain('background: var(--stet-avatar-color, var(--stet-cluster));')
    const neutral = block(css, css.indexOf('.avatar:not([data-color]) {'))
    expect(neutral).toContain('color: var(--stet-cluster-text);')
    for (const theme of [light, dark]) {
      expect(ratio(theme, '--stet-cluster-text', '--stet-cluster')).toBeGreaterThanOrEqual(TEXT)
    }
  })
})

describe('touch hit areas', () => {
  const coarse = [...css.matchAll(/@media \(pointer: coarse\)/g)]
    .map((m) => block(css, m.index ?? 0))
    .join('\n')

  it('gives every touch target a hit area of the shared size', () => {
    expect(light['--stet-hit']).toBe(`${metrics.HIT_SIZE}px`)
    const rule = block(coarse, coarse.indexOf('.bar button::after'))
    expect(rule).toContain('width: max(100%, var(--stet-hit));')
    expect(rule).toContain('height: max(100%, var(--stet-hit));')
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
      ['.bar', '--stet-control-lg'],
      ['.head-actions', '--stet-control-md'],
      ['.comment-tools', '--stet-control-sm'],
    ]) {
      const rule = block(coarse, coarse.indexOf(`${group} {`))
      expect(rule, group).toContain(`gap: calc(var(--stet-hit) - var(${control}));`)
    }
  })

  it('sets field text to 16 px on touch so the page never zooms', () => {
    expect(light['--stet-text-field-touch']).toBe('16px')
    expect(props(block(coarse, coarse.indexOf(':host')))['--stet-text-field']).toBe(
      'var(--stet-text-field-touch)',
    )
    expect(block(css, css.search(/^\.field \{/m))).toContain('font-size: var(--stet-text-field);')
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
