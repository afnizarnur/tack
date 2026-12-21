import { PIN_SIZE as PIN } from './ui/metrics'

export type Rect = { left: number; top: number; width: number; height: number }
export type Side = 'right' | 'left' | 'below' | 'above' | 'point'
export type Placement = { x: number; y: number; side: Side }

const GAP = 12
export const MARGIN = 8
const POINT_GAP = 8

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(min, max)))
}

export function placeCard(
  element: Rect,
  point: { x: number; y: number },
  card: { width: number; height: number },
  viewport: { width: number; height: number },
): Placement {
  const minX = MARGIN
  const minY = MARGIN
  const maxX = viewport.width - MARGIN - card.width
  const maxY = viewport.height - MARGIN - card.height
  const fitsTall = maxY >= minY
  const fitsWide = maxX >= minX
  const right = Math.max(element.left + element.width, point.x + PIN)
  const left = Math.min(element.left, point.x)
  const bottom = Math.max(element.top + element.height, point.y)
  const top = Math.min(element.top, point.y - PIN)
  const sideY = clamp(point.y, minY, maxY)
  const stackX = clamp(point.x, minX, maxX)

  if (fitsTall) {
    const x = right + GAP
    if (x >= minX && x <= maxX) return { x, y: sideY, side: 'right' }
    const xl = left - GAP - card.width
    if (xl >= minX && xl <= maxX) return { x: xl, y: sideY, side: 'left' }
  }
  if (fitsWide) {
    const y = bottom + GAP
    if (y >= minY && y <= maxY) return { x: stackX, y, side: 'below' }
    const ya = top - GAP - card.height
    if (ya >= minY && ya <= maxY) return { x: stackX, y: ya, side: 'above' }
  }
  let x = point.x + PIN + POINT_GAP
  if (x > maxX) x = point.x - POINT_GAP - card.width
  return { x: clamp(x, minX, maxX), y: clamp(point.y - PIN, minY, maxY), side: 'point' }
}

export function cardOrigin(placement: Placement, point: { x: number; y: number }): string {
  if (placement.side === 'left') return '100% 0'
  if (placement.side === 'above') return `${point.x - placement.x}px 100%`
  if (placement.side === 'below') return `${point.x - placement.x}px 0`
  if (placement.side === 'point' && placement.x < point.x) return '100% 0'
  return '0 0'
}
