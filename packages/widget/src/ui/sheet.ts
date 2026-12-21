import { useLayoutEffect } from 'preact/hooks'
import { isModal } from '../dialogs'
import { scrollAboveSheet, sheetRoom } from '../layout'
import { safe } from '../sync'
import { SHEET_CLEARANCE } from './metrics'

const KEYBOARD_MIN = 1

function visual(): VisualViewport | null {
  return typeof window.visualViewport === 'object' ? window.visualViewport : null
}

export function fitSheet(sheet: HTMLElement) {
  const { inset, room } = sheetRoom(innerHeight, visual())
  sheet.style.setProperty('--stet-sheet-inset', `${inset}px`)
  sheet.style.setProperty('--stet-sheet-room', `${room}px`)
  if (inset >= KEYBOARD_MIN) sheet.dataset.keyboard = ''
  else delete sheet.dataset.keyboard
}

export function useSheetViewport(ref: { current: HTMLElement | null }, active: boolean) {
  useLayoutEffect(() => {
    const sheet = ref.current
    if (!sheet || !active) return
    const refit = safe(() => fitSheet(sheet))
    refit()
    const view = visual()
    view?.addEventListener('resize', refit)
    view?.addEventListener('scroll', refit)
    window.addEventListener('resize', refit)
    return () => {
      view?.removeEventListener('resize', refit)
      view?.removeEventListener('scroll', refit)
      window.removeEventListener('resize', refit)
    }
  }, [active])
}

function shiftY(el: HTMLElement): number {
  try {
    const transform = getComputedStyle(el).transform
    return transform && transform !== 'none' ? new DOMMatrixReadOnly(transform).m42 : 0
  } catch {
    return 0
  }
}

function scrollsInside(el: Element): boolean {
  if (el.closest('dialog') && isModal(el.closest('dialog') as Element)) return true
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (node === document.body || node === document.documentElement) return false
    const overflow = getComputedStyle(node).overflowY
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight)
      return true
  }
  return false
}

export function revealAboveSheet(
  el: Element | null | undefined,
  sheet: HTMLElement | null,
): boolean {
  if (!el?.isConnected || !sheet?.isConnected) return false
  const top = sheet.getBoundingClientRect().top - shiftY(sheet)
  const rect = el.getBoundingClientRect()
  const delta = scrollAboveSheet(
    { top: rect.top, bottom: rect.top + rect.height },
    top,
    SHEET_CLEARANCE,
  )
  if (delta === 0) return false
  if (scrollsInside(el)) el.scrollIntoView({ block: 'center', inline: 'nearest' })
  else window.scrollBy({ top: delta, behavior: 'instant' })
  return true
}
