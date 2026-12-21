import { MARGIN } from './place'
import { CARD_WIDTH, LIST_INSET, LIST_WIDTH, PHONE_BELOW } from './ui/metrics'

export function sheetBelow(): number {
  return Math.max(PHONE_BELOW, CARD_WIDTH + 2 * MARGIN + LIST_WIDTH + LIST_INSET)
}

export const SHEET_BELOW = sheetBelow()

export function isSheet(width: number): boolean {
  return width < SHEET_BELOW
}
