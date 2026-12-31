import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { formatHex8, parse } from 'culori'
import { buildCss } from '../scripts/build'
import { resolve, type Values, valuesFor } from './css'
import before from './ink-before.json'

const generated = readFileSync(join(import.meta.dir, '../generated/tokens.css'), 'utf8')
const derived = readFileSync(join(import.meta.dir, '../../widget/src/ui/derived.css'), 'utf8')

// The resolved badge is gone and entrances moved to motion.css. Pins became SVG, so their box-shadow parts are gone and the shadow is a filter, which counts blur twice. Comment mode shows only a pin, so the box around an element and its label are gone.
const REPLACED = new Set(
  [
    'badge',
    'badge-text',
    'icon-badge',
    'stroke-badge',
    'enter-scale',
    'enter-shift',
    'list-shift',
    'pin-halo',
    'pin-shadow',
    'pin-edge',
    'pin-line',
    'pin-line-gap',
    'ring-gap',
    'ring-width',
    'outline-width',
    'pick-pad',
    'pick-tint',
    'label-max',
    'label-height',
    'label-room',
  ].map((name) => `--tack-${name}`),
)

const now = (name: string) => name.replace('--tack-inverse', '--tack-accent')

function normal(value: string): string {
  return value
    .replace(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi, (colour) => formatHex8(parse(colour)) ?? colour)
    .replace(/\b0px\b/g, '0')
    .replace(/["']/g, '')
    .replace(/\s*,\s*/g, ', ')
    .split(/, (?=(?:inset )?-?\d)/)
    .sort()
    .join(', ')
}

for (const mode of ['light', 'dark'] as const) {
  test(`Ink in ${mode} has the values Tack had before themes`, () => {
    const values = valuesFor(`${derived}\n${generated}`, 'ink', mode)
    const old: Values = before[mode]
    const changed = Object.keys(old).flatMap((name) => {
      if (REPLACED.has(name)) return []
      const was = normal(resolve(old, old[name]))
      const is = values[now(name)] && normal(resolve(values, values[now(name)]))
      return was === is ? [] : [`${name}: ${was} is now ${is}`]
    })
    expect(changed).toEqual([])
  })
}

test('the committed CSS is up to date', async () => {
  expect(await buildCss()).toBe(generated)
})
