type Rgb = [number, number, number]

const NAMED: Record<string, string> = {
  red: '#cf1e0b',
  black: '#17181a',
  blue: '#0b55e0',
  green: '#007a47',
  yellow: '#ffc81f',
}

const WHITE = '#ffffff'
const INK = '#17181a'
const BLACK = '#000000'
const DARK_SURFACE = '#1f1f22'
const LIGHT_BUTTON = '#ececee'
const READABLE = 4.5
const VISIBLE = 1.5
const HOVER_SHIFT = 0.16

export function readAccent(raw: string): string | null {
  const value = raw.trim().toLowerCase()
  if (Object.hasOwn(NAMED, value)) return NAMED[value]
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(value)
  if (short)
    return `#${short
      .slice(1)
      .map((digit) => digit + digit)
      .join('')}`
  return /^#[0-9a-f]{6}$/.test(value) ? value : null
}

const toRgb = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((channel) => {
    const v = channel / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

function mix(from: string, to: string, amount: number): string {
  const end = toRgb(to)
  const channels = toRgb(from).map((c, i) => Math.round(c + (end[i] - c) * amount))
  return `#${channels.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

export type Button = { fill: string; text: string; hover: string }

// The hovered button moves away from its text, so the text only gets easier to read.
export function buttonFor(accent: string, mode: 'light' | 'dark'): Button {
  const lost = mode === 'dark' && contrast(accent, DARK_SURFACE) < VISIBLE
  const fill = lost ? LIGHT_BUTTON : accent
  const text = [WHITE, INK].find((colour) => contrast(fill, colour) >= READABLE) ?? BLACK
  const hover = mix(fill, text === WHITE ? BLACK : WHITE, HOVER_SHIFT)
  return { fill, text, hover }
}

function block(selector: string, { fill, text, hover }: Button): string {
  return `${selector}{--tack-accent:${fill};--tack-accent-text:${text};--tack-accent-hover:${hover}}`
}

// Rules and not inline styles, so a page can still set the tokens on tack-root itself.
export function accentCss(accent: string | null): string {
  if (!accent) return ''
  const host = '[data-tack-theme="tack"]'
  const dark = buttonFor(accent, 'dark')
  return [
    block(`:host(${host})`, buttonFor(accent, 'light')),
    block(`:host(${host}[data-tack-mode="dark"])`, dark),
    `@media (prefers-color-scheme: dark){${block(`:host(${host}:not([data-tack-mode]))`, dark)}}`,
  ].join('\n')
}
