import type { Anchor } from '@stet/shared'
import { queryAll, STABLE_ATTRIBUTES } from './selector'
import { elementText } from './text'

function pick(matches: Element[], anchor: Anchor): Element {
  const sameText = matches.filter((el) => elementText(el) === anchor.text)
  if (sameText.length > 0) {
    const atIndex = anchor.index === undefined ? undefined : matches[anchor.index]
    return atIndex && sameText.includes(atIndex) ? atIndex : sameText[0]
  }
  return (anchor.index === undefined ? undefined : matches[anchor.index]) ?? matches[0]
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
  return (text.match(/\p{L}/gu)?.length ?? 0) >= 3
}

function movedSibling(match: Element, anchor: Anchor): Element | null {
  if (!identifies(anchor.text) || elementText(match) === anchor.text) return null
  const loose = anchor.selector.replace(/:nth-of-type\(\d+\)\s*$/, '')
  if (loose === anchor.selector) return null
  const sameText = queryAll(match.ownerDocument, loose).filter(
    (el) => elementText(el) === anchor.text,
  )
  return sameText.length === 1 ? sameText[0] : null
}

export function resolveAnchor(anchor: Anchor, root: ParentNode): Element | null {
  const matches = queryAll(root, anchor.selector)
  if (matches.length === 1) return movedSibling(matches[0], anchor) ?? matches[0]
  if (matches.length > 1) return pick(matches, anchor)
  return anchor.stableId ? byStableId(anchor.stableId, root) : null
}
