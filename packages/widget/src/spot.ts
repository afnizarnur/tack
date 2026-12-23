import type { Spot, ThreadSummary } from '@tack/shared'
import { sizeLabel } from '@tack/shared/size'
import { PIN_SIZE } from './ui/metrics'

export const REFRESH_DISTANCE = 24
const MAX_Y = 1_000_000

function pageSize(): { width: number; height: number } {
  const { scrollWidth, scrollHeight } = document.documentElement
  return { width: scrollWidth || innerWidth, height: scrollHeight || innerHeight }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max))
}

export function spotAt(clientX: number, clientY: number): Spot {
  const x = clamp((clientX + scrollX) / pageSize().width, 0, 1)
  return { x: Math.round(x * 10_000) / 10_000, y: clamp(Math.round(clientY + scrollY), 0, MAX_Y) }
}

export function spotPoint(spot: Spot): { x: number; y: number } {
  const page = pageSize()
  return {
    x: clamp(spot.x * page.width, 0, page.width - PIN_SIZE) - scrollX,
    y: clamp(spot.y, PIN_SIZE, page.height) - scrollY,
  }
}

export function needsRefresh(t: ThreadSummary, now: Spot, width: number): boolean {
  const saved = t.anchor.spot
  if (!saved) return true
  if (sizeLabel(width) !== t.size) return false
  return Math.hypot((now.x - saved.x) * width, now.y - saved.y) > REFRESH_DISTANCE
}
