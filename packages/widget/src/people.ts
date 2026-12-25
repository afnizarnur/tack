import { createContext, Fragment, h } from 'preact'
import { useContext, useState } from 'preact/hooks'

export const PERSON_COLORS = [
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#DC2626',
  '#C2410C',
  '#B45309',
  '#0369A1',
  '#4F46E5',
] as const

type PersonLike = {
  id: string
  name: string
  isAgent?: boolean
  picture?: string | null
  guest?: boolean
}

export function personIndex(id: string): number {
  let hash = 0x811c9dc5
  for (const byte of new TextEncoder().encode(id)) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash % PERSON_COLORS.length
}

export function personColor(id: string): string {
  return PERSON_COLORS[personIndex(id)]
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

function Spark() {
  return h(
    'svg',
    { class: 'spark', viewBox: '0 0 16 16', 'aria-hidden': 'true' },
    h('path', {
      d: 'M8 1.75C8.45 5.6 10.4 7.55 14.25 8 10.4 8.45 8.45 10.4 8 14.25 7.55 10.4 5.6 8.45 1.75 8 5.6 7.55 7.55 5.6 8 1.75Z',
    }),
  )
}

function Photo({ src }: { src: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return h('img', {
    class: 'photo',
    alt: '',
    // Safari starts loading as soon as src is set, so the policy has to come first.
    referrerpolicy: 'no-referrer',
    src,
    draggable: false,
    onError: () => setFailed(true),
  })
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
      'data-color': agent ? undefined : String(personIndex(person.id)),
      'aria-hidden': 'true',
    },
    agent ? h(Spark, null) : initials(person.name),
    !agent && person.picture ? h(Photo, { key: person.picture, src: person.picture }) : null,
  )
}

const AGENT_FOR = ', for '

/** On when others here have a checked name, so a typed one is not mistaken for that. */
export const MarkGuests = createContext(false)

export const useGuestMark = (person?: { guest?: boolean }): boolean =>
  useContext(MarkGuests) && !!person?.guest

export function PersonName({ person }: { person: PersonLike }) {
  const marked = useGuestMark(person)
  const at = person.isAgent ? person.name.indexOf(AGENT_FOR) : -1
  if (marked) {
    // Beside the name and not in it, where a long name would cut it off.
    return h(
      Fragment,
      null,
      h('span', { class: 'name', dir: 'auto' }, person.name),
      h('span', { class: 'meta' }, 'Guest'),
    )
  }
  if (at <= 0) return h('span', { class: 'name', dir: 'auto' }, person.name)
  return h(
    'span',
    { class: 'name', dir: 'auto' },
    person.name.slice(0, at),
    h('span', { class: 'name-sub' }, person.name.slice(at)),
  )
}
