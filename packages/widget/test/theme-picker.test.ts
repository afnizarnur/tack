import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { themeCss, themeGroups, themePicker } from '../scripts/theme-picker'
import { readAccent } from '../src/accent'
import { THEMES } from '../src/theme'

const ROOT = join(import.meta.dirname, '../../..')
const markdown = readFileSync(join(ROOT, 'docs/themes.md'), 'utf8')
const tokens = readFileSync(join(ROOT, 'packages/tokens/generated/tokens.css'), 'utf8')
const input = { markdown, tokens, themes: THEMES }
const changed = (from: string, to: string) => {
  expect(markdown).toContain(from)
  return { ...input, markdown: markdown.replace(from, to) }
}

describe('the list of themes in the text', () => {
  test('has every theme once, in the right group', () => {
    const { light, dark } = themeGroups(input)
    expect([...light, ...dark].sort()).toEqual(Object.keys(THEMES).sort())
    expect(light.slice(0, 2)).toEqual(['tack', 'ink'])
    expect(dark).toContain('console')
  })

  test.each([
    ['a missing theme', '`linen`, ', '', '"linen" is missing'],
    ['an unknown theme', '`linen`', '`linnen`', '"linnen" is not a theme'],
    ['a theme that is there twice', '`linen`', '`linen`, `linen`', '"linen" is there twice'],
    ['a dark theme among the light ones', '`linen`', '`linen`, `tide`', '"tide" is a dark theme'],
    ['a light theme among the dark ones', '`tide`', '`tide`, `taxi`', '"taxi" is a light theme'],
    ['no list', '- Dark:', '- Night:', 'no "- Dark:" list'],
  ])('%s stops the build', (_, from, to, why) => {
    expect(() => themeGroups(changed(from, to))).toThrow(why)
  })

  test('a theme only the widget knows stops the build', () => {
    const themes = { ...THEMES, mint: THEMES.ink }
    expect(() => themeGroups({ ...input, themes })).toThrow('no theme named "mint"')
  })
})

describe('the picker', () => {
  const html = themePicker(input)
  const frame = /<iframe[^>]*><\/iframe>/.exec(html)?.[0] ?? ''
  // happy-dom logs an error for every frame.
  const page = new DOMParser().parseFromString(html.replace(frame, ''), 'text/html')
  const radios = [...page.querySelectorAll<HTMLInputElement>('input[name="theme"]')]

  test('is hidden until its script runs, and loads no sample by itself', () => {
    expect(page.querySelector('.picker')?.hasAttribute('hidden')).toBe(true)
    expect(frame).toContain('title=')
    expect(frame).not.toContain('src=')
  })

  test('has one named choice for each theme, starting with the one in the text', () => {
    expect(radios.map((radio) => radio.value).sort()).toEqual(Object.keys(THEMES).sort())
    expect(new Set(radios.map((radio) => radio.name))).toEqual(new Set(['theme']))
    expect(radios.filter((radio) => radio.hasAttribute('checked')).map((r) => r.value)).toEqual([
      'paper',
    ])
    const groups = [...page.querySelectorAll('[role="group"]')].map(
      (group) => page.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent,
    )
    expect(groups).toEqual(['Light', 'Dark'])
  })

  test('offers the button colours the widget knows, starting with its own', () => {
    const accents = [...page.querySelectorAll<HTMLInputElement>('input[name="accent"]')]
    expect(accents.map((radio) => radio.value).filter((name) => !readAccent(name))).toEqual([])
    expect(accents.find((radio) => radio.hasAttribute('checked'))?.value).toBe('red')
  })

  test('needs a real theme in the first script tag', () => {
    const wrong = changed('data-tack-theme="paper"', 'data-tack-theme="papier"')
    expect(() => themePicker(wrong)).toThrow('first script tag')
  })
})

describe('the tokens for the swatches and the sample', () => {
  const css = themeCss(tokens)

  test('are the real ones, for every theme and both looks of ink', () => {
    for (const id of Object.keys(THEMES)) expect(css).toContain(`[data-tack-theme="${id}"]`)
    expect(css).toMatch(/\[data-tack-theme="paper"\] \{[^}]*--tack-surface: #f7efe3;/)
    expect(css).toMatch(
      /prefers-color-scheme: dark\) \{\s*:not\(tack-root\)\[data-tack-theme="ink"\][^{]*\{[^}]*--tack-surface: #161618;/,
    )
  })

  test('leave out what is not used, and nothing they point to is missing', () => {
    expect(css).not.toContain(':host')
    expect(css).not.toContain('--tack-tool')
    for (const [, name] of css.matchAll(/var\((--tack-[\w-]+)/g)) {
      expect(css).toContain(`${name}:`)
    }
  })

  test('leave the widget on the page alone', () => {
    const selectors = [...css.matchAll(/^\s*(\S*\[data-tack-theme[^{]*) \{/gm)].map((m) => m[1])
    expect(selectors.length).toBeGreaterThan(20)
    for (const selector of selectors) expect(selector).toMatch(/^:not\(tack-root\)/)
  })

  test('a token that was renamed stops the build', () => {
    expect(() => themeCss(tokens.replaceAll('--tack-raised:', '--tack-lifted:'))).toThrow('raised')
  })
})
