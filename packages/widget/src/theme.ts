const OPTIONS = {
  pin: ['teardrop', 'speech', 'tag', 'tile'],
  avatar: ['round', 'square'],
  sidebar: ['floating', 'docked'],
  rows: ['plain', 'ruled', 'cards'],
} as const

type Choice = keyof typeof OPTIONS
export type Choices = { [K in Choice]: (typeof OPTIONS)[K][number] }
export type Pin = Choices['pin']

const choices = (
  pin: Pin,
  avatar: Choices['avatar'],
  sidebar: Choices['sidebar'],
  rows: Choices['rows'],
): Choices => ({ pin, avatar, sidebar, rows })

export const THEMES = {
  ink: choices('teardrop', 'round', 'floating', 'plain'),
  paper: choices('teardrop', 'round', 'floating', 'ruled'),
  linen: choices('speech', 'round', 'floating', 'cards'),
  oracle: choices('tag', 'round', 'docked', 'ruled'),
  office: choices('speech', 'round', 'docked', 'ruled'),
  iris: choices('teardrop', 'round', 'floating', 'plain'),
  console: choices('tag', 'square', 'docked', 'plain'),
  midnight: choices('tile', 'square', 'floating', 'plain'),
  darkroom: choices('teardrop', 'round', 'floating', 'plain'),
  nebula: choices('teardrop', 'round', 'floating', 'plain'),
  lantern: choices('teardrop', 'round', 'floating', 'plain'),
  ember: choices('teardrop', 'round', 'floating', 'plain'),
  aubergine: choices('tile', 'square', 'docked', 'plain'),
  tomato: choices('speech', 'round', 'floating', 'plain'),
  frost: choices('teardrop', 'round', 'floating', 'plain'),
  tide: choices('tile', 'round', 'floating', 'cards'),
  sunset: choices('teardrop', 'round', 'floating', 'cards'),
  bubblegum: choices('teardrop', 'round', 'floating', 'cards'),
  taxi: choices('tag', 'round', 'floating', 'plain'),
  arcade: choices('tile', 'square', 'floating', 'cards'),
}

export type ThemeId = keyof typeof THEMES
export type Mode = 'light' | 'dark'
export type ThemeSetup = { id: ThemeId; mode: Mode | null } & Choices

const IDS = Object.keys(THEMES) as ThemeId[]
const MODES: Mode[] = ['light', 'dark']

export function readTheme(
  data: DOMStringMap,
  warn: (text: string) => void = console.warn,
): ThemeSetup {
  const unknown: string[] = []
  function pick<T extends string>(name: string, raw: string | undefined, allowed: readonly T[]) {
    const value = raw?.trim().toLowerCase()
    if (!value) return null
    const found = allowed.find((option) => option === value)
    if (!found) unknown.push(`${name} "${raw?.trim()}"`)
    return found ?? null
  }
  const id = pick('theme', data.tackTheme, IDS) ?? 'ink'
  const mode = pick('mode', data.tackMode, MODES)
  const own = THEMES[id]
  const setup: ThemeSetup = {
    id,
    mode: id === 'ink' ? mode : null,
    pin: pick('pin', data.tackPin, OPTIONS.pin) ?? own.pin,
    avatar: pick('avatar', data.tackAvatar, OPTIONS.avatar) ?? own.avatar,
    sidebar: pick('sidebar', data.tackSidebar, OPTIONS.sidebar) ?? own.sidebar,
    rows: pick('rows', data.tackRows, OPTIONS.rows) ?? own.rows,
  }
  if (unknown.length > 0) warn(`Tack: unknown ${unknown.join(', ')}. Using the defaults.`)
  return setup
}

export function applyTheme(host: HTMLElement, setup: ThemeSetup): void {
  host.dataset.tackTheme = setup.id
  if (setup.mode) host.dataset.tackMode = setup.mode
  host.dataset.tackPin = setup.pin
  host.dataset.tackAvatar = setup.avatar
  host.dataset.tackSidebar = setup.sidebar
  host.dataset.tackRows = setup.rows
}
