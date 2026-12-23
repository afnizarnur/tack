import type { Anchor } from '@tack/shared'
import { isIgnored, safeText } from '../sanitize'
import { spotAt } from '../spot'
import { isInsideTackRoot, queryAll, selectorFor, stableIdFor } from './selector'

export function anchorTarget(el: Element): Element {
  if (isInsideTackRoot(el)) return el
  let target = el
  let root = target.getRootNode()
  while (root instanceof ShadowRoot) {
    target = root.host
    root = target.getRootNode()
  }
  return target
}

function percent(value: number, start: number, size: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(start) || !(size > 0) || !Number.isFinite(size)) {
    return 50
  }
  const raw = ((value - start) / size) * 100
  return Math.round(Math.min(100, Math.max(0, raw)) * 100) / 100
}

export function buildAnchor(el: Element, clientX: number, clientY: number): Anchor {
  const target = anchorTarget(el)
  const selector = selectorFor(target)
  const rect = target.getBoundingClientRect()
  const position = queryAll(target.ownerDocument, selector).indexOf(target)
  const stableId = isIgnored(target) ? undefined : stableIdFor(target, 0)
  return {
    selector,
    ...(stableId ? { stableId } : {}),
    text: safeText(target),
    index: Math.max(0, position),
    offsetX: percent(clientX, rect.left, rect.width),
    offsetY: percent(clientY, rect.top, rect.height),
    spot: spotAt(clientX, clientY),
  }
}
