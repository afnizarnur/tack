import { h } from 'preact'

export const PERSON_COLORS = [
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#DC2626',
  '#EA580C',
  '#B45309',
  '#0369A1',
  '#4F46E5',
] as const

export type PersonLike = { id: string; name: string; isAgent?: boolean }

export function personColor(id: string): string {
  let hash = 0x811c9dc5
  for (const byte of new TextEncoder().encode(id)) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return PERSON_COLORS[hash % PERSON_COLORS.length]
}

function firstCharacter(text: string): string {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(
      text,
    )) {
      return segment
    }
    return ''
  }
  return Array.from(text)[0] ?? ''
}

export function initials(name: string): string {
  const trimmed = name.trim()
  if (!/[\p{L}\p{N}]/u.test(trimmed)) return firstCharacter(trimmed)
  return trimmed
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
    .slice(0, 2)
    .map((word) => firstCharacter(word.replace(/^[^\p{L}\p{N}]+/u, '')).toUpperCase())
    .join('')
}

export function Spark() {
  return h(
    'svg',
    { class: 'spark', viewBox: '0 0 12 12', 'aria-hidden': 'true' },
    h('path', {
      d: 'M6 0.5C6.4 3.6 8.4 5.6 11.5 6 8.4 6.4 6.4 8.4 6 11.5 5.6 8.4 3.6 6.4 0.5 6 3.6 5.6 5.6 3.6 6 0.5Z',
    }),
  )
}

export function Avatar({
  person,
  size = 20,
  muted = false,
}: {
  person: PersonLike
  size?: 20 | 28
  muted?: boolean
}) {
  const agent = !!person.isAgent
  return h(
    'span',
    {
      class: `avatar${agent ? ' agent' : ''}${muted ? ' muted' : ''}`,
      'data-size': String(size),
      style: agent || muted ? undefined : { background: personColor(person.id) },
      'aria-hidden': 'true',
    },
    agent ? h(Spark, null) : initials(person.name),
  )
}
