import { MARGIN } from './place'
import { CARD_WIDTH, LIST_INSET, LIST_WIDTH, PHONE_BELOW } from './ui/metrics'

export function sheetBelow(): number {
  return Math.max(PHONE_BELOW, CARD_WIDTH + 2 * MARGIN + LIST_WIDTH + LIST_INSET)
}

export const SHEET_BELOW = sheetBelow()

export function isSheet(width: number): boolean {
  return width < SHEET_BELOW
}

export type VisualViewportLike = { height: number; offsetTop: number; scale?: number }

const UNZOOMED = 0.01

export type SheetRoom = { inset: number; room: number }

export function sheetRoom(layoutHeight: number, visual: VisualViewportLike | null): SheetRoom {
  if (!visual || !(visual.height > 0)) return { inset: 0, room: layoutHeight }
  if (Math.abs((visual.scale ?? 1) - 1) > UNZOOMED) return { inset: 0, room: layoutHeight }
  const bottom = Math.min(layoutHeight, Math.max(0, visual.offsetTop) + visual.height)
  return {
    inset: Math.max(0, Math.round(layoutHeight - bottom)),
    room: Math.round(bottom - Math.max(0, visual.offsetTop)),
  }
}

export function scrollAboveSheet(
  element: { top: number; bottom: number },
  sheetTop: number,
  margin: number,
): number {
  const room = sheetTop - 2 * margin
  if (element.top >= margin && element.bottom <= sheetTop - margin) return 0
  if (element.bottom - element.top > room) return element.top - margin
  if (element.top < margin) return element.top - margin
  return element.bottom - (sheetTop - margin)
}
