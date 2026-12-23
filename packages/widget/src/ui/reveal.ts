import type { ThreadSummary } from '@tack/shared'
import { spotPoint } from '../spot'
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
  if (el) {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior })
    return
  }
  if (!thread.anchor.spot) return
  const { y } = spotPoint(thread.anchor.spot)
  window.scrollBy({ top: y - innerHeight / 2, behavior })
}
