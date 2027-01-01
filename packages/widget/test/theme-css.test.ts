import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { THEMES } from '../src/theme'

const DIR = join(import.meta.dirname, '..', 'src', 'ui', 'themes')
const files = existsSync(DIR) ? readdirSync(DIR) : []

const LOOK =
  /^(--tack-[\w-]+|color|background(-.+)?|border(-.+)?|outline(-.+)?|box-shadow|filter|backdrop-filter|fill|stroke(-.+)?|opacity|content|translate)$/
const BAR_ONLY = ['gap', 'padding', 'min-width', 'width', 'height', 'overflow']
const HIDEABLE = /\.(brand|pin-shine|pin-rim-inner|pin-rim|pin-face)\b/

type Rule = { selectors: string[]; properties: string[] }

function rulesIn(css: string): Rule[] {
  const plain = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@supports[^{]*\{([\s\S]*?\})\s*\}/g, '$1')
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, head, body]) => ({
    selectors: head.split(/,(?![^(]*\))/).map((selector) => selector.trim()),
    properties: body
      .split(';')
      .map((line) => line.split(':')[0].trim())
      .filter(Boolean),
  }))
}

function allowed(property: string, selector: string): boolean {
  if (property === 'translate') return selector.includes('.pin-face')
  if (LOOK.test(property)) return true
  if (property === 'font-size') return /\.list-title$/.test(selector)
  if (property === 'display') return HIDEABLE.test(selector)
  return BAR_ONLY.includes(property) && /\.bar\b/.test(selector)
}

describe('theme details', () => {
  it('belong to a known theme', () => {
    expect(files.length).toBeGreaterThan(10)
    for (const file of files) expect(Object.keys(THEMES)).toContain(file.replace('.css', ''))
  })

  it.each(files)('%s only reaches its own theme and only changes looks', (file) => {
    const id = file.replace('.css', '')
    const host = `:host([data-tack-theme="${id}"])`
    const wrong = rulesIn(readFileSync(join(DIR, file), 'utf8')).flatMap((rule) =>
      rule.selectors.flatMap((selector) => [
        ...(selector.startsWith(host) ? [] : [`${selector} reaches other themes`]),
        ...rule.properties
          .filter((property) => !allowed(property, selector))
          .map((property) => `${selector} sets ${property}`),
      ]),
    )
    expect(wrong).toEqual([])
  })

  it('the round panel stays out of the themes that did not ask for it', () => {
    const css = readFileSync(join(DIR, '..', 'panel.css'), 'utf8').replace(
      /@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*\s*\}/g,
      '',
    )
    const selectors = rulesIn(css.replace(/@media[^{]+\{/g, '')).flatMap((rule) => rule.selectors)
    expect(selectors.length).toBeGreaterThan(30)
    const own = [':host([data-tack-panel="round"]', ':host([data-tack-theme="tack"]']
    expect(selectors.filter((s) => !own.some((start) => s.startsWith(start)))).toEqual([])
  })
})
