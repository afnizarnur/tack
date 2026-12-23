import type { ThreadSummary } from '@tack/shared'
import { spotPoint } from '../spot'
import { pinPoint } from '../track'
import type { AnchorCache } from './Pins'

function prefersReducedMotion(): boolean {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function revealPin(cache: AnchorCache, thread: ThreadSummary): void {
  const behavior = prefersReducedMotion() ? 'auto' : 'smooth'
  const el = cache.element(thread.id)
  if (el && el.getBoundingClientRect().height <= innerHeight) {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior })
    return
  }
  const point = el
    ? pinPoint(thread.anchor, el)
    : thread.anchor.spot && spotPoint(thread.anchor.spot)
  if (!point) return
  const { y } = point
  window.scrollBy({ top: y - innerHeight / 2, behavior })
}
