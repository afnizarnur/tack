import type { ReactionEmoji, ReactionSummary, ThreadEvent } from '@stet/shared'
import { REACTIONS } from '@stet/shared/reaction-list'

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

export type BodyPart = { text: string; href?: string }

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi
const TRAILING = /[.,;:!?)\]}]+$/

function safeHref(text: string): string | null {
  try {
    const url = new URL(text)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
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
    const link = match[0].replace(TRAILING, '')
    const href = link.length > 'https://'.length ? safeHref(link) : null
    push(body.slice(last, start))
    if (href) parts.push({ text: link, href: link })
    else push(link)
    last = start + link.length
  }
  push(body.slice(last))
  return parts
}

export function excerpt(body: string, max = 80): string {
  const line = body.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max)}…` : line
}
