import type { ReactionEmoji, ReactionSummary, ThreadEvent, ThreadSummary } from '@stet/shared'
import { REACTIONS } from '@stet/shared/reaction-list'
import { clipCodePoints } from './sanitize'

const SENTENCES: Record<ThreadEvent['type'], string> = {
  created: 'commented',
  replied: 'replied',
  edited: 'edited a comment',
  deleted: 'deleted a comment',
  resolved: 'resolved',
  reopened: 'reopened',
}

export function historySentence(event: ThreadEvent): string {
  return `${event.actor.name} ${SENTENCES[event.type]}`
}

function inOrder(list: ReactionSummary[]): ReactionSummary[] {
  return [...list].sort((a, b) => REACTIONS.indexOf(a.emoji) - REACTIONS.indexOf(b.emoji))
}

export function toggleReaction(
  list: ReactionSummary[],
  emoji: ReactionEmoji,
  on: boolean,
  name: string,
): ReactionSummary[] {
  const existing = list.find((r) => r.emoji === emoji)
  if (on) {
    if (existing?.mine) return list
    const next = existing
      ? { ...existing, count: existing.count + 1, mine: true, names: [...existing.names, name] }
      : { emoji, count: 1, mine: true, names: [name] }
    return inOrder([...list.filter((r) => r !== existing), next])
  }
  if (!existing?.mine) return list
  if (existing.count <= 1) return list.filter((r) => r !== existing)
  const at = existing.names.lastIndexOf(name)
  const names = at === -1 ? existing.names : existing.names.filter((_, i) => i !== at)
  return list.map((r) => (r === existing ? { ...r, count: r.count - 1, mine: false, names } : r))
}

export function mergeReaction(
  current: ReactionSummary[],
  source: ReactionSummary[],
  emoji: ReactionEmoji,
): ReactionSummary[] {
  const taken = source.find((r) => r.emoji === emoji)
  const rest = current.filter((r) => r.emoji !== emoji)
  return inOrder(taken ? [...rest, taken] : rest)
}

export function reactionNames(reaction: ReactionSummary): string {
  const names = reaction.names.join(', ')
  const more = reaction.count - reaction.names.length
  return more > 0 ? `${names} and ${more} more` : names
}

type BodyPart = { text: string; href?: string }

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi
export const MAX_LINK = 2000
const MAX_TRIM = 10
const TRAILING = '.,;:!?]}'

export function safeHref(text: string): string | null {
  try {
    const url = new URL(text)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function count(text: string, char: string): number {
  let n = 0
  for (let i = 0; i < text.length; i++) if (text[i] === char) n++
  return n
}

export function linkEnd(link: string): number {
  let end = link.length
  for (let steps = 0; steps < MAX_TRIM && end > 0; steps++) {
    const char = link[end - 1]
    if (char === ')') {
      const before = link.slice(0, end - 1)
      if (count(before, '(') > count(before, ')')) break
    } else if (!TRAILING.includes(char)) {
      break
    }
    end--
  }
  return end
}

export function bodyParts(body: string): BodyPart[] {
  const parts: BodyPart[] = []
  let last = 0
  const push = (text: string) => {
    if (!text) return
    const prev = parts[parts.length - 1]
    if (prev && !prev.href) prev.text += text
    else parts.push({ text })
  }
  for (const match of body.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0
    const raw = match[0]
    if (raw.length > MAX_LINK) continue
    const link = raw.slice(0, linkEnd(raw))
    const href = link.length > 'https://'.length ? safeHref(link) : null
    if (!href) continue
    push(body.slice(last, start))
    parts.push({ text: link, href: link })
    last = start + link.length
  }
  push(body.slice(last))
  return parts
}

export function excerpt(body: string, max = 80): string {
  const line = body.replace(/\s+/g, ' ').trim()
  const cut = clipCodePoints(line, max)
  return cut === line ? line : `${cut}…`
}

const QUOTE_MAX = 120

export function elementTag(selector: string): string {
  const steps = selector.trim().split(/\s*>\s*|\s+/)
  const last = steps[steps.length - 1] ?? ''
  return /^[a-z][a-z0-9-]*/i.exec(last)?.[0].toLowerCase() ?? 'element'
}

export function quoteFor(t: Pick<ThreadSummary, 'element' | 'anchor'>): {
  text: string
  isTag: boolean
} {
  const line = t.element.text.replace(/\s+/g, ' ').trim()
  if (!line) return { text: elementTag(t.anchor.selector), isTag: true }
  const chars = Array.from(line)
  return {
    text: chars.length > QUOTE_MAX ? `${chars.slice(0, QUOTE_MAX).join('')}…` : line,
    isTag: false,
  }
}
