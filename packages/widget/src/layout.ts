import { MARGIN } from './place'
import { CARD_WIDTH, LIST_INSET, LIST_WIDTH, PHONE_BELOW } from './ui/metrics'

export function sheetBelow(): number {
  return Math.max(PHONE_BELOW, CARD_WIDTH + 2 * MARGIN + LIST_WIDTH + LIST_INSET)
}

const SHEET_BELOW = sheetBelow()

export function isSheet(width: number): boolean {
  return width < SHEET_BELOW
}

type VisualViewportLike = { height: number; offsetTop: number; scale?: number }

const UNZOOMED = 0.01

type SheetRoom = { inset: number; room: number }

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

/** A thread opens at half so the page stays in view, and the list opens tall. */
export type SheetStop = 'half' | 'tall'

const HALF = 0.55
const PAGE_LEFT = 40
/** Less than this leaves no room for a comment between the header and the reply. */
const HALF_MIN = 320
const KEYBOARD_LEFT = 12

export function sheetStops(room: number, keyboard: boolean): Record<SheetStop, number> {
  if (keyboard) return { half: room - KEYBOARD_LEFT, tall: room - KEYBOARD_LEFT }
  const tall = room - PAGE_LEFT
  return { half: Math.min(tall, Math.max(HALF_MIN, Math.round(room * HALF))), tall }
}

/** How far a flick carries on, in ms of its speed at the end. */
const CARRY_MS = 160

export function sheetTarget(drag: {
  /** What is left of the sheet on screen, in px. */
  height: number
  /** Speed at the end in px per ms, down is positive. */
  velocity: number
  /** The lower height. Less than half the screen for a short thread. */
  low: number
  /** Null for a sheet with one height. */
  tall: number | null
}): SheetStop | 'closed' {
  const end = drag.height - drag.velocity * CARRY_MS
  if (drag.tall !== null && end > (drag.low + drag.tall) / 2) return 'tall'
  return end < drag.low / 2 ? 'closed' : 'half'
}
