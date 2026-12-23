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

type Scroller = { el: Element; left: number; top: number; width: number; height: number }

function scrollersAround(el: Element): { scrollers: Scroller[]; fixed: boolean } {
  const { body, documentElement } = el.ownerDocument
  const scrollers: Scroller[] = []
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node === body || node === documentElement) break
    const style = getComputedStyle(node)
    const scrolls = /auto|scroll|hidden/.test(`${style.overflowX} ${style.overflowY}`)
    if (node !== el && scrolls) {
      const { left, top } = node.getBoundingClientRect()
      scrollers.push({ el: node, left, top, width: node.clientWidth, height: node.clientHeight })
    }
    if (style.position === 'fixed') return { scrollers, fixed: true }
  }
  return { scrollers, fixed: false }
}

function within(delta: number, position: number, max: number): number {
  return Math.max(-position, Math.min(delta, Math.max(0, max - position)))
}

export function revealPin(cache: AnchorCache, thread: ThreadSummary, jump = false): void {
  const behavior = jump ? 'instant' : prefersReducedMotion() ? 'auto' : 'smooth'
  const el = cache.element(thread.id)
  const start = el
    ? pinPoint(thread.anchor, el)
    : thread.anchor.spot && spotPoint(thread.anchor.spot)
  if (!start) return
  let { x, y } = start
  const { scrollers, fixed } = el ? scrollersAround(el) : { scrollers: [], fixed: false }
  for (const box of scrollers) {
    const { scrollLeft, scrollTop, scrollWidth, scrollHeight } = box.el
    const outside = x < box.left || x > box.left + box.width
    const left = outside
      ? within(x - box.left - box.width / 2, scrollLeft, scrollWidth - box.width)
      : 0
    const top = within(y - box.top - box.height / 2, scrollTop, scrollHeight - box.height)
    box.el.scrollBy({ left, top, behavior })
    x -= left
    y -= top
  }
  if (!fixed) window.scrollBy({ top: y - innerHeight / 2, behavior })
}
