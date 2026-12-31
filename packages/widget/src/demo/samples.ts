import type { Comment, Person, ReactionEmoji, ThreadDetail } from '@tack/shared'
import { pagePath } from '@tack/shared/page-path'
import { sizeLabel } from '@tack/shared/size'
import { buildAnchor } from '../anchor/build'
import { buildRecord } from '../record'

type SampleComment = {
  by: string
  text: string
  /** Minutes before the page was opened. */
  ago?: number
  reactions?: Partial<Record<ReactionEmoji, string[]>>
}

export type Sample = SampleComment & {
  /** Lets the page open this thread with `openThread(name)`. */
  name?: string
  /** CSS selector of the element the pin sits on. */
  on: string
  /** Where on that element, in percent from its left and top edges. */
  at?: [number, number]
  replies?: SampleComment[]
  resolved?: { by: string; ago?: number }
}

export type DemoConfig = {
  /** Names in this list are shown as assistants. */
  agents?: string[]
  /** Addresses of photos, by name. Everyone else gets their initials. */
  pictures?: Record<string, string>
  samples?: Sample[]
}

const MINUTE = 60_000
const CENTRE: [number, number] = [50, 50]

export function readConfig(root: ParentNode = document): DemoConfig {
  const block = root.querySelector('script[data-tack-demo]')
  if (!block) return {}
  try {
    return (JSON.parse(block.textContent ?? '') as DemoConfig | null) ?? {}
  } catch {
    console.warn('Tack demo: the sample comments are not valid JSON.')
    return {}
  }
}

function toThread(
  sample: Sample,
  index: number,
  pageUrl: string,
  now: number,
  person: (name: string) => Person,
): ThreadDetail | null {
  const el = document.querySelector(sample.on)
  if (!el) return null
  const id = sample.name || `sample-${index + 1}`
  const [offsetX, offsetY] = sample.at ?? CENTRE
  const box = el.getBoundingClientRect()
  const anchor = buildAnchor(
    el,
    box.left + (box.width * offsetX) / 100,
    box.top + (box.height * offsetY) / 100,
  )
  const before = (minutes = 0) => now - minutes * MINUTE
  const comments = [sample, ...(sample.replies ?? [])].map(
    ({ by, text, ago, reactions }, at): Comment => ({
      id: `${id}-${at + 1}`,
      threadId: id,
      author: person(by),
      body: text,
      createdAt: before(ago),
      editedAt: null,
      mine: false,
      reactions: Object.entries(reactions ?? {}).map(([emoji, names]) => ({
        emoji: emoji as ReactionEmoji,
        count: names.length,
        mine: false,
        names,
      })),
    }),
  )
  const { resolved } = sample
  const resolvedAt = resolved ? before(resolved.ago) : null
  return {
    id,
    pagePath: pagePath(pageUrl),
    pageUrl,
    anchor: { ...anchor, offsetX, offsetY },
    element: buildRecord(el),
    viewport: { width: innerWidth, height: innerHeight },
    size: sizeLabel(innerWidth),
    theme: 'light',
    deployVersion: null,
    kind: null,
    status: resolved ? 'resolved' : 'open',
    createdBy: comments[0].author,
    createdAt: comments[0].createdAt,
    resolvedBy: resolved ? person(resolved.by) : null,
    resolvedAt,
    resolvedVersion: null,
    resolvedChanges: null,
    commentCount: comments.length,
    lastActivityAt: Math.max(resolvedAt ?? 0, ...comments.map((c) => c.createdAt)),
    comments,
    events: [],
  }
}

export function buildSamples(
  { samples, agents, pictures }: DemoConfig,
  pageUrl: string,
  now: number,
): ThreadDetail[] {
  const person = (name: string): Person => {
    const isAgent = !!agents?.includes(name)
    const picture = pictures?.[name] ?? null
    return { id: `demo:${name}`, name, isAgent, picture, signedIn: !isAgent, guest: false }
  }
  if (!Array.isArray(samples)) return []
  return samples.flatMap((sample, index) => {
    try {
      return toThread(sample, index, pageUrl, now, person) ?? []
    } catch {
      return []
    }
  })
}
