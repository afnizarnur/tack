import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Color, converter, parse, wcagContrast } from 'culori'
import { THEMES } from '../../widget/src/theme'
import { resolve, type Values, valuesFor } from './css'

const DIR = join(import.meta.dir, '../tokens/themes')
const css = ['../../widget/src/ui/derived.css', '../generated/tokens.css']
  .map((path) => readFileSync(join(import.meta.dir, path), 'utf8'))
  .join('\n')

const rgb = converter('rgb')
const COLOUR = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi

function colours(values: Values, name: string): Color[] {
  const text = resolve(values, `var(--tack-${name})`)
  return (text.match(COLOUR) ?? []).map((found) => {
    const colour = parse(found)
    if (!colour) throw new Error(`${name}: not a colour: ${found}`)
    return colour
  })
}

function over(top: Color, bottom: Color, strength = 1): Color {
  const [t, b] = [rgb(top), rgb(bottom)]
  const a = (t.alpha ?? 1) * strength
  const mix = (x: number, y: number) => x * a + y * (1 - a)
  return { mode: 'rgb', r: mix(t.r, b.r), g: mix(t.g, b.g), b: mix(t.b, b.b) }
}

const WHITE = parse('white') as Color
const BLACK = parse('black') as Color

const solid = (colour: Color): Color[] =>
  (colour.alpha ?? 1) < 1 ? [over(colour, WHITE), over(colour, BLACK)] : [colour]

// Everything text can sit on: each gradient stop, the field, a hovered row, and a theme's own panels.
function surfaces(values: Values): Color[] {
  const stops = colours(values, 'card-fill').flatMap(solid)
  const [panel] = colours(values, 'panel')
  const bases = stops.map((stop) => over(panel, stop))
  const [field] = colours(values, 'surface-2')
  const [ink] = colours(values, 'text-1')
  const mixed = resolve(values, 'var(--tack-hover)').startsWith('color-mix')
  const strength = Number.parseFloat(values['--tack-hover-mix']) / 100
  const hovered = (base: Color) =>
    mixed ? over(ink, base, strength) : over(colours(values, 'hover')[0], base)
  return bases.flatMap((base) => [base, over(field, base), hovered(base)])
}

type Pair = [text: string, on: string | null, min: number]

const PAIRS: Pair[] = [
  ['text-1', null, 4.5],
  ['text-2', null, 4.5],
  ['text-3', null, 4.5],
  ['danger', null, 4.5],
  ['text-1', 'raised', 4.5],
  ['danger', 'raised', 4.5],
  ['accent-text', 'accent', 4.5],
  ['accent-text', 'accent-hover', 4.5],
  ['tool-text', 'tool', 4.5],
  ['tool-text-1', 'tool', 4.5],
  ['tool-on-text', 'tool-on', 4.5],
  ['tip-text', 'tip', 4.5],
  ['google-text', 'google', 4.5],
  ['unread', 'raised', 3],
  ['unread', 'tool', 3],
  ['focus', 'raised', 3],
  ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((i): Pair[] => [
    [`person-text-${i}`, `person-${i}`, 4.5],
    [`pin-text-${i}`, `pin-${i}`, 4.5],
  ]),
]

export function failuresIn(theme: string, values: Values): string[] {
  return PAIRS.flatMap(([text, on, min]) => {
    const backs = on ? colours(values, on).flatMap(solid) : surfaces(values)
    const [front] = colours(values, text)
    const lowest = Math.min(...backs.map((back) => wcagContrast(over(front, back), back)))
    return lowest >= min
      ? []
      : [`${theme}: ${text} on ${on ?? 'the card'} ${lowest.toFixed(2)} < ${min}`]
  })
}

const files = readdirSync(DIR).map((file) => file.replace('.json', ''))
const themes = files.filter((id) => !id.endsWith('-dark'))

describe('themes', () => {
  test('there is a token file for each theme the widget knows', () => {
    expect(themes.sort()).toEqual(Object.keys(THEMES).sort())
  })

  test('every theme sets the same tokens', () => {
    const names = (id: string) =>
      Object.keys(JSON.parse(readFileSync(join(DIR, `${id}.json`), 'utf8')).theme).sort()
    for (const id of files) expect([id, names(id)]).toEqual([id, names('ink')])
  })

  test('text, buttons, pins and signals can be read in every theme', () => {
    expect(themes.flatMap((id) => failuresIn(id, valuesFor(css, id)))).toEqual([])
    for (const id of ['ink', 'tack']) {
      expect(failuresIn(`${id}, dark`, valuesFor(css, id, 'dark'))).toEqual([])
    }
  })

  // Text on surface-2 over raised, as in packages/widget/public/theme-sample.css.
  test('the sample on the Themes page of the docs can be read in every theme', () => {
    const low = (id: string, values: Values) => {
      const [raised] = colours(values, 'raised').flatMap(solid)
      const page = over(colours(values, 'surface-2')[0], raised)
      const row = over(colours(values, 'surface')[0], page)
      return ['text-1', 'text-2'].flatMap((name) =>
        [page, row]
          .map((back) => wcagContrast(over(colours(values, name)[0], back), back))
          .filter((contrast) => contrast < 4.5)
          .map((contrast) => `${id}: ${name} ${contrast.toFixed(2)}`),
      )
    }
    expect(themes.flatMap((id) => low(id, valuesFor(css, id)))).toEqual([])
    for (const id of ['ink', 'tack']) {
      expect(low(`${id}, dark`, valuesFor(css, id, 'dark'))).toEqual([])
    }
  })

  test("Aubergine's sidebar can be read in its own colours", () => {
    const own = readFileSync(
      join(import.meta.dir, '../../widget/src/ui/themes/aubergine.css'),
      'utf8',
    )
    const host = ':host([data-tack-theme="aubergine"])'
    const plain = valuesFor(css, 'aubergine')
    const block = (selector: string) =>
      valuesFor(own.replaceAll(`${host} ${selector} {`, ':host {'), 'none')
    const list = { ...plain, ...block('.list') }
    expect(failuresIn('sidebar', list).filter((line) => !/tool|tip|google/.test(line))).toEqual([])
    const row = {
      ...list,
      ...block('.list-row[aria-current="true"]'),
      '--tack-card-fill': '#ffffff',
      '--tack-surface-2': '#ffffff',
    }
    expect(failuresIn('open row', row).filter((line) => /text-\d on the card/.test(line))).toEqual(
      [],
    )
  })
})
