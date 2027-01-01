import { readAccent } from './accent'

const OPTIONS = {
  pin: ['teardrop', 'speech', 'tag', 'tile'],
  avatar: ['round', 'square'],
  sidebar: ['floating', 'docked'],
  rows: ['plain', 'ruled', 'cards'],
  motion: ['calm', 'crisp', 'springy'],
} as const

type Choice = keyof typeof OPTIONS
export type Choices = { [K in Choice]: (typeof OPTIONS)[K][number] }
export type Pin = Choices['pin']

const choices = (
  pin: Pin,
  avatar: Choices['avatar'],
  sidebar: Choices['sidebar'],
  rows: Choices['rows'],
  motion: Choices['motion'] = 'calm',
): Choices => ({ pin, avatar, sidebar, rows, motion })

export const THEMES = {
  tack: choices('teardrop', 'round', 'floating', 'plain', 'springy'),
  ink: choices('teardrop', 'round', 'floating', 'plain'),
  paper: choices('teardrop', 'round', 'floating', 'ruled'),
  linen: choices('speech', 'round', 'floating', 'cards'),
  oracle: choices('tag', 'round', 'docked', 'ruled', 'crisp'),
  office: choices('speech', 'round', 'docked', 'ruled', 'crisp'),
  iris: choices('teardrop', 'round', 'floating', 'plain'),
  umia: choices('teardrop', 'round', 'floating', 'plain', 'springy'),
  console: choices('tag', 'square', 'docked', 'plain', 'crisp'),
  midnight: choices('tile', 'square', 'floating', 'plain'),
  darkroom: choices('teardrop', 'round', 'floating', 'plain', 'crisp'),
  nebula: choices('teardrop', 'round', 'floating', 'plain'),
  lantern: choices('teardrop', 'round', 'floating', 'plain'),
  ember: choices('teardrop', 'round', 'floating', 'plain'),
  aubergine: choices('tile', 'square', 'docked', 'plain'),
  tomato: choices('speech', 'round', 'floating', 'plain', 'springy'),
  frost: choices('teardrop', 'round', 'floating', 'plain'),
  tide: choices('tile', 'round', 'floating', 'cards'),
  sunset: choices('teardrop', 'round', 'floating', 'cards'),
  bubblegum: choices('teardrop', 'round', 'floating', 'cards', 'springy'),
  taxi: choices('tag', 'round', 'floating', 'plain', 'springy'),
  arcade: choices('tile', 'square', 'floating', 'cards', 'springy'),
}

export type ThemeId = keyof typeof THEMES
export type Mode = 'light' | 'dark'
export type ThemeSetup = { id: ThemeId; mode: Mode | null; accent: string | null } & Choices

const IDS = Object.keys(THEMES) as ThemeId[]
const MODES: Mode[] = ['light', 'dark']
const FOLLOW_SYSTEM: ThemeId[] = ['tack', 'ink']
/** These share the layout and motion in panel.css. */
const ROUND_PANEL: ThemeId[] = ['tack', 'umia']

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
  // "clover" is the old name of "umia". Pages that were shared before the change still use it.
  const named = data.tackTheme?.trim().toLowerCase() === 'clover' ? 'umia' : data.tackTheme
  const id = pick('theme', named, IDS) ?? 'tack'
  const mode = pick('mode', data.tackMode, MODES)
  const own = THEMES[id]
  const rawAccent = data.tackAccent?.trim()
  const accent = rawAccent ? readAccent(rawAccent) : null
  if (rawAccent && !accent) unknown.push(`accent "${rawAccent}"`)
  const setup: ThemeSetup = {
    id,
    mode: FOLLOW_SYSTEM.includes(id) ? mode : null,
    accent: id === 'tack' ? accent : null,
    pin: pick('pin', data.tackPin, OPTIONS.pin) ?? own.pin,
    avatar: pick('avatar', data.tackAvatar, OPTIONS.avatar) ?? own.avatar,
    sidebar: pick('sidebar', data.tackSidebar, OPTIONS.sidebar) ?? own.sidebar,
    rows: pick('rows', data.tackRows, OPTIONS.rows) ?? own.rows,
    motion: pick('motion', data.tackMotion, OPTIONS.motion) ?? own.motion,
  }
  if (unknown.length > 0) warn(`Tack: unknown ${unknown.join(', ')}. Using the defaults.`)
  return setup
}

export function applyTheme(host: HTMLElement, setup: ThemeSetup): void {
  host.dataset.tackTheme = setup.id
  if (ROUND_PANEL.includes(setup.id)) host.dataset.tackPanel = 'round'
  else delete host.dataset.tackPanel
  if (setup.mode) host.dataset.tackMode = setup.mode
  host.dataset.tackPin = setup.pin
  host.dataset.tackAvatar = setup.avatar
  host.dataset.tackSidebar = setup.sidebar
  host.dataset.tackRows = setup.rows
  host.dataset.tackMotion = setup.motion
}
