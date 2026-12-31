import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast, readAccent } from '../src/accent'
import { THEMES } from '../src/theme'

const PUBLIC = join(import.meta.dirname, '../public')
const read = (file: string) => readFileSync(join(PUBLIC, file), 'utf8')
const css = read('look.css')
const NAMES = ['red', 'black', 'blue', 'green', 'yellow', 'white']

type Values = Record<string, string>

function blocks(source: string, pin: string): Values {
  const out: Values = {}
  for (const [, selector, body] of source.matchAll(/(:root[^{]*?) \{([^}]*)\}/g)) {
    if (selector !== ':root' && selector !== `:root[data-pin="${pin}"]`) continue
    for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[name] = value.trim()
  }
  return out
}

const at = css.indexOf('@media (prefers-color-scheme: dark)')
const looks = NAMES.flatMap((pin) => {
  const light = blocks(css.slice(0, at), pin)
  return [
    [`${pin}, light`, light],
    [`${pin}, dark`, { ...light, ...blocks(css.slice(at), pin) }],
  ] as [string, Values][]
})

const TEXT = 4.5
const PAIRS: [string, string, number][] = [
  ['on-field', 'field', TEXT],
  ['on-field-2', 'field', TEXT],
  ['button-text', 'button', TEXT],
  ['accent-text', 'accent', TEXT],
  ['ink', 'sheet', TEXT],
  ['ink', 'soft', TEXT],
  ['ink', 'grey', TEXT],
  ['text', 'sheet', TEXT],
  ['text', 'raised', TEXT],
  ['text-2', 'sheet', TEXT],
  ['text-2', 'soft', TEXT],
  ['text-2', 'grey', TEXT],
  ['text-2', 'raised', TEXT],
  ['on-deep', 'deep', TEXT],
  ['on-deep-2', 'deep', TEXT],
  ['edge', 'sheet', 3],
]

describe('the look of the landing page and the docs', () => {
  it.each(looks)('can be read with a %s pin', (_, values) => {
    const low = PAIRS.flatMap(([text, on, min]) => {
      const ratio = contrast(values[text], values[on])
      return ratio >= min ? [] : [`${text} on ${on}: ${ratio.toFixed(2)} < ${min}`]
    })
    expect(low).toEqual([])
  })

  it('has the three pictures of every pin and one shadow, and nothing else', () => {
    const wanted = NAMES.flatMap((name) =>
      ['', '-logo', '-standing'].map((kind) => `${name}${kind}.webp`),
    ).concat('shadow.webp')
    expect(readdirSync(join(PUBLIC, 'pins')).sort()).toEqual(wanted.sort())
    const used = [...css.matchAll(/url\("\/([^"]+)"\)/g)].map(([, path]) => path)
    for (const path of used) expect(existsSync(join(PUBLIC, path)), path).toBe(true)
  })

  it('names the same pins everywhere', () => {
    const script = /PINS = \[([^\]]+)\]/.exec(read('pin.js'))?.[1] ?? ''
    expect([...script.matchAll(/'(\w+)'/g)].map(([, name]) => name)).toEqual(NAMES)
    const choices = read('index.html').matchAll(/name="pin" value="(\w+)"/g)
    expect([...choices].map(([, name]) => name)).toEqual(NAMES)
  })

  it('offers every theme the widget has', () => {
    const offered = [...read('index.html').matchAll(/data-look="(\w+)"/g)].map(([, name]) => name)
    expect(offered.sort()).toEqual(Object.keys(THEMES).sort())
  })

  it('gives each pin the button colour of the setting with its name', () => {
    for (const [name, values] of looks.filter(([look]) => look.endsWith('light'))) {
      const pin = name.split(',')[0]
      expect(values.accent, name).toBe(readAccent(pin === 'white' ? 'red' : pin))
    }
  })
})
