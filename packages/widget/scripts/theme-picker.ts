import type { THEMES, ThemeId } from '../src/theme'
import { PIN_PATHS } from '../src/ui/pin-shape'

// What the swatches and the sample page draw with.
const TOKENS = [
  'surface',
  'surface-2',
  'raised',
  'card-fill',
  'line',
  'text-1',
  'text-2',
  'accent',
  'accent-text',
  'font',
  'font-title',
  'radius-md',
  'weight-medium',
]

// Only a dark theme sets this one itself: it comes from dark.json.
const DARK_TOKEN = '--tack-chip-mine-tint:'

const FOLLOW_SYSTEM = ['tack', 'ink']
const ACCENTS = ['red', 'black', 'blue', 'green', 'yellow']

export type Groups = { light: ThemeId[]; dark: ThemeId[] }

type Input = { markdown: string; tokens: string; themes: typeof THEMES }

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

const label = (id: string) => id[0].toUpperCase() + id.slice(1)

function isDark(tokens: string, id: string): boolean {
  const selector = `:host([data-tack-theme="${id}"]) {`
  const at = tokens.indexOf(selector)
  if (at < 0) throw new Error(`the tokens have no theme named "${id}"`)
  return tokens.slice(at, tokens.indexOf('}', at)).includes(DARK_TOKEN)
}

// The groups and their order come from the text. The names must be the ones the widget knows.
export function themeGroups({ markdown, tokens, themes }: Input): Groups {
  const listed = (name: string) => {
    const line = new RegExp(`^- ${name}: (.+)$`, 'm').exec(markdown)?.[1]
    if (!line) throw new Error(`docs/themes.md has no "- ${name}:" list of themes`)
    return [...line.matchAll(/`([^`]+)`/g)].map((match) => match[1])
  }
  const light = listed('Light')
  const dark = listed('Dark')
  const all = [...light, ...dark]
  const known = Object.keys(themes)
  const darkIds = known.filter((id) => isDark(tokens, id))
  const problems = [
    ...known.filter((id) => !all.includes(id)).map((id) => `"${id}" is missing`),
    ...all.filter((id) => !known.includes(id)).map((id) => `"${id}" is not a theme`),
    ...all.filter((id, at) => all.indexOf(id) !== at).map((id) => `"${id}" is there twice`),
    ...light.filter((id) => darkIds.includes(id)).map((id) => `"${id}" is a dark theme`),
    ...dark
      .filter((id) => known.includes(id) && !darkIds.includes(id))
      .map((id) => `"${id}" is a light theme`),
  ]
  if (problems.length > 0) {
    throw new Error(`The list in docs/themes.md is wrong: ${problems.join(', ')}`)
  }
  return { light, dark } as Groups
}

// The widget's tokens for a normal page: an element with data-tack-theme gets that theme's values.
// Not the widget itself, whose own rules would lose to these.
export function themeCss(tokens: string): string {
  const found = new Set<string>()
  const lines = withoutComments(tokens)
    .replace(/:host\((.+)\) \{/g, ':not(tack-root)$1 {')
    .replace(/:host \{/g, ':not(tack-root)[data-tack-theme] {')
    .split('\n')
    .filter((line) => {
      const name = /^\s*--tack-([\w-]+):/.exec(line)?.[1]
      if (!name) return line.trim() !== ''
      if (TOKENS.includes(name)) found.add(name)
      return found.has(name)
    })
  const missing = TOKENS.filter((name) => !found.has(name))
  if (missing.length > 0) throw new Error(`There is no token named ${missing.join(', ')}`)
  return `${lines.join('\n').replace(/[^{}\n]+\{\n\}\n/g, '')}\n`
}

// Hidden until docs-themes.js runs, so a page without scripts shows no dead control.
export function themePicker(input: Input): string {
  const { light, dark } = themeGroups(input)
  const first = /data-tack-theme="([^"]*)"/.exec(input.markdown)?.[1]
  if (![...light, ...dark].some((id) => id === first)) {
    throw new Error('The first script tag in docs/themes.md needs a data-tack-theme that exists')
  }
  const option = (id: ThemeId) => {
    const attributes = [
      `value="${id}"`,
      id === first ? 'checked' : '',
      FOLLOW_SYSTEM.includes(id) ? 'aria-describedby="system-note"' : '',
    ]
    return `<label><input type="radio" name="theme" autocomplete="off" ${attributes.filter(Boolean).join(' ')}><span class="swatch" data-tack-theme="${id}" aria-hidden="true">Aa<svg viewBox="0 0 28 34"><path d="${PIN_PATHS[input.themes[id].pin]}"/></svg></span>${label(id)}</label>`
  }
  const group = (
    name: string,
    ids: ThemeId[],
  ) => `<div role="group" aria-labelledby="${name}-themes">
<p id="${name}-themes">${label(name)}</p>
<div class="options">
${ids.map(option).join('\n')}
</div>
</div>`
  return `<div class="picker" hidden>
<fieldset>
<legend>Try a theme</legend>
${group('light', light)}
${group('dark', dark)}
</fieldset>
<fieldset class="accents">
<legend>Button colour</legend>
<div class="options">
${ACCENTS.map((name) => `<label><input type="radio" name="accent" autocomplete="off" value="${name}"${name === 'red' ? ' checked' : ''}><span class="dab ${name}" aria-hidden="true"></span>${label(name)}</label>`).join('\n')}
</div>
</fieldset>
<iframe title="Sample prototype with comments"></iframe>
<p class="note">This is a sample. Nothing you write in it is sent or saved. <span id="system-note">Tack and Ink follow your light or dark setting.</span></p>
</div>
<script src="/docs-themes.js"></script>
`
}
