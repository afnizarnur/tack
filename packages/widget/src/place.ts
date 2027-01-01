import { PIN_SIZE as PIN } from './ui/metrics'

export type Rect = { left: number; top: number; width: number; height: number }
type Side = 'right' | 'left' | 'below' | 'above'
export type Placement = { x: number; y: number; side: Side }

const GAP = 12
export const MARGIN = 8

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(min, max)))
}

export function placeCard(
  pin: { x: number; y: number },
  card: { width: number; height: number },
  viewport: { width: number; height: number },
): Placement {
  const maxX = viewport.width - MARGIN - card.width
  const maxY = viewport.height - MARGIN - card.height
  const pinTop = pin.y - PIN
  const level = clamp(pinTop, MARGIN, maxY)

  const right = pin.x + PIN + GAP
  if (right >= MARGIN && right <= maxX) return { x: right, y: level, side: 'right' }
  const left = pin.x - GAP - card.width
  if (left >= MARGIN && left <= maxX) return { x: left, y: level, side: 'left' }

  const x = clamp(pin.x, MARGIN, maxX)
  const above = pinTop - GAP - card.height
  if (pin.y + GAP > maxY && above >= MARGIN) return { x, y: above, side: 'above' }
  return { x, y: clamp(pin.y + GAP, MARGIN, maxY), side: 'below' }
}

/** Keeps a card off the toolbar, which would cover its buttons or the reply. */
export function placeClear(
  pin: { x: number; y: number },
  card: { width: number; height: number },
  viewport: { width: number; height: number },
  bar: Rect | null,
): Placement {
  const placement = placeCard(pin, card, viewport)
  const { x, y } = placement
  const covered =
    bar &&
    x < bar.left + bar.width + MARGIN &&
    bar.left < x + card.width + MARGIN &&
    y < bar.top + bar.height &&
    bar.top < y + card.height + MARGIN
  return covered ? placeCard(pin, card, { ...viewport, height: bar.top }) : placement
}

export function toolbarBy(card: HTMLElement): Rect | null {
  const bar = (card.getRootNode() as ParentNode).querySelector?.('.bar')
  return bar?.getBoundingClientRect() ?? null
}

export function cardOrigin(placement: Placement, point: { x: number; y: number }): string {
  if (placement.side === 'left') return '100% 0'
  if (placement.side === 'above') return `${point.x - placement.x}px 100%`
  if (placement.side === 'below') return `${point.x - placement.x}px 0`
  return '0 0'
}
