import type { Anchor } from '@stet/shared'
import { isOwnSelector, queryAll, STABLE_ATTRIBUTES } from './selector'
import { anchorText, clipText } from './text'

interface Saved {
  selector: string
  text: string
  index: number | undefined
  stableId: string | undefined
}

function normalise(anchor: unknown): Saved {
  const a = (typeof anchor === 'object' && anchor !== null ? anchor : {}) as Record<string, unknown>
  const index = a.index
  return {
    selector: typeof a.selector === 'string' ? a.selector : '',
    text: typeof a.text === 'string' ? clipText(a.text) : '',
    index: typeof index === 'number' && Number.isInteger(index) && index >= 0 ? index : undefined,
    stableId: typeof a.stableId === 'string' && a.stableId !== '' ? a.stableId : undefined,
  }
}

function pick(matches: Element[], saved: Saved): Element {
  const atIndex = saved.index === undefined ? undefined : matches[saved.index]
  const sameText = matches.filter((el) => anchorText(el) === saved.text)
  if (sameText.length > 0) {
    return atIndex && sameText.includes(atIndex) ? atIndex : sameText[0]
  }
  return atIndex ?? matches[0]
}

function byStableId(stableId: string, root: ParentNode): Element | null {
  const value = CSS.escape(stableId)
  const selectors = [...STABLE_ATTRIBUTES.map((attr) => `[${attr}="${value}"]`), `#${value}`]
  for (const selector of selectors) {
    const matches = queryAll(root, selector)
    if (matches.length === 1) return matches[0]
  }
  return null
}

export function identifies(text: string): boolean {
  return typeof text === 'string' && (text.match(/\p{L}/gu)?.length ?? 0) >= 3
}

function movedSibling(match: Element, saved: Saved, root: ParentNode): Element | null {
  if (!identifies(saved.text) || anchorText(match) === saved.text) return null
  const loose = saved.selector.replace(/:nth-of-type\(\d+\)$/, '')
  if (loose === saved.selector) return null
  const sameText = queryAll(root, loose).filter((el) => anchorText(el) === saved.text)
  return sameText.length === 1 ? sameText[0] : null
}

export function resolveAnchor(anchor: Anchor, root: ParentNode): Element | null {
  const saved = normalise(anchor)
  const matches = isOwnSelector(saved.selector) ? queryAll(root, saved.selector) : []
  if (matches.length === 1) return movedSibling(matches[0], saved, root) ?? matches[0]
  if (matches.length > 1) return pick(matches, saved)
  return saved.stableId ? byStableId(saved.stableId, root) : null
}
