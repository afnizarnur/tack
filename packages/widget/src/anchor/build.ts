import type { Anchor } from '@stet/shared'
import { queryAll, selectorFor, stableIdFor } from './selector'
import { elementText } from './text'

const MAX_TEXT = 500

function percent(value: number, start: number, size: number): number {
  if (!(size > 0)) return 50
  const raw = ((value - start) / size) * 100
  return Math.round(Math.min(100, Math.max(0, raw)) * 100) / 100
}

export function buildAnchor(el: Element, clientX: number, clientY: number): Anchor {
  const selector = selectorFor(el)
  const rect = el.getBoundingClientRect()
  const position = queryAll(el.ownerDocument, selector).indexOf(el)
  const stableId = stableIdFor(el, 0)
  return {
    selector,
    ...(stableId ? { stableId } : {}),
    text: elementText(el).slice(0, MAX_TEXT),
    index: Math.max(0, position),
    offsetX: percent(clientX, rect.left, rect.width),
    offsetY: percent(clientY, rect.top, rect.height),
  }
}
