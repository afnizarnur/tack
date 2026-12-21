import { MARGIN } from './place'

export const CARD_WIDTH = 300
export const LIST_WIDTH = 340
export const LIST_INSET = 16
export const PHONE_BELOW = 640

export function sheetBelow(): number {
  return Math.max(PHONE_BELOW, CARD_WIDTH + 2 * MARGIN + LIST_WIDTH + LIST_INSET)
}

export const SHEET_BELOW = sheetBelow()

export function isSheet(width: number): boolean {
  return width < SHEET_BELOW
}
