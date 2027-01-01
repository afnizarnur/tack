import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { isModal } from '../dialogs'
import { type SheetStop, scrollAboveSheet, sheetRoom, sheetStops, sheetTarget } from '../layout'
import { safe } from '../sync'
import { PIN_SIZE, SHEET_CLEARANCE, TAP_SLOP } from './metrics'
import { reducedMotion } from './reveal'

const KEYBOARD_MIN = 1

function visual(): VisualViewport | null {
  return typeof window.visualViewport === 'object' ? window.visualViewport : null
}

function measure() {
  const { inset, room } = sheetRoom(innerHeight, visual())
  return { inset, room, ...sheetStops(room, inset >= KEYBOARD_MIN) }
}

function fitSheet(sheet: HTMLElement) {
  const { inset, room, half, tall } = measure()
  sheet.style.setProperty('--tack-sheet-half', `${half}px`)
  sheet.style.setProperty('--tack-sheet-tall', `${tall}px`)
  sheet.style.setProperty('--tack-sheet-inset', `${inset}px`)
  sheet.style.setProperty('--tack-sheet-room', `${room}px`)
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

const SETTLE_MS = 300
const SETTLE_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'
const SPEED_MS = 80
const GRAB = '.sheet-grip, .card-head, .list-head'
const KEEP = 'input[type="text"], textarea, .menu'

type Box = { height: number; down: number }

function frame({ height, down }: Box): Keyframe {
  return {
    height: `${height}px`,
    maxHeight: `${height}px`,
    transform: `translateY(${down}px)`,
  }
}

function slide(sheet: HTMLElement, from: Box, to: Box): Animation | null {
  if (reducedMotion() || typeof sheet.animate !== 'function') return null
  return sheet.animate([frame(from), frame(to)], { duration: SETTLE_MS, easing: SETTLE_EASE })
}

function letGo(sheet: HTMLElement) {
  for (const name of ['height', 'max-height', 'transform']) sheet.style.removeProperty(name)
}

type SheetOptions = {
  active: boolean
  /** Null for a sheet with one height. */
  start: SheetStop | null
  /** Asked when it is swiped away. False makes it spring back. */
  mayClose?: () => boolean
  onClose: () => void
}

/** Two heights, and a drag on the handle or the header. What scrolls inside never resizes it. */
export function useSheetDrag(ref: { current: HTMLElement | null }, options: SheetOptions) {
  const { active, start } = options
  const [stop, setStop] = useState(start)
  const latest = useRef(options)
  latest.current = options
  const running = useRef<Animation | null>(null)
  const chosen = useRef(false)

  function settle(next: SheetStop, from: Box) {
    const sheet = ref.current
    if (!sheet) return
    letGo(sheet)
    if (start) sheet.dataset.stop = next
    running.current = slide(sheet, from, { height: sheet.offsetHeight, down: 0 })
    if (start) setStop(next)
  }

  function toggle() {
    const sheet = ref.current
    chosen.current = true
    if (sheet) settle(stop === 'tall' ? 'half' : 'tall', { height: sheet.offsetHeight, down: 0 })
  }

  /** Opens tall when the content would not even fit there, until someone picks a height. */
  function sizeFor(needed: number) {
    const sheet = ref.current
    if (!sheet || !active || chosen.current) return
    const next = needed > measure().tall ? 'tall' : 'half'
    if (next !== stop) settle(next, { height: sheet.offsetHeight, down: 0 })
  }

  const settleRef = useRef(settle)
  settleRef.current = settle

  useLayoutEffect(() => {
    const sheet = ref.current
    if (!sheet || !active) return
    let down: { id: number; x: number; y: number } | null = null
    let drag: { y: number; height: number; low: number; tall: number | null } | null = null
    let box: Box = { height: 0, down: 0 }
    let marks: { y: number; t: number }[] = []
    let swallow = false

    const begin = (event: PointerEvent) => {
      running.current?.cancel()
      const height = sheet.offsetHeight
      let low = height
      if (sheet.dataset.stop === 'tall') {
        sheet.dataset.stop = 'half'
        low = sheet.offsetHeight
        sheet.dataset.stop = 'tall'
      }
      drag = { y: event.clientY, height, low, tall: start ? measure().tall : null }
      marks = []
      swallow = true
      sheet.setPointerCapture(event.pointerId)
    }

    const onDown = safe((event: PointerEvent) => {
      const target = event.target as Element
      swallow = false
      if (!event.isPrimary || event.button !== 0 || drag) return
      if (!target.closest(GRAB) || target.closest(KEEP)) return
      down = { id: event.pointerId, x: event.clientX, y: event.clientY }
    })

    const onMove = safe((event: PointerEvent) => {
      if (event.pointerId !== down?.id) return
      if (!drag) {
        const y = Math.abs(event.clientY - down.y)
        if (y < TAP_SLOP || y < Math.abs(event.clientX - down.x)) return
        begin(event)
      }
      if (!drag) return
      marks = [...marks.filter((m) => event.timeStamp - m.t < SPEED_MS)]
      marks.push({ y: event.clientY, t: event.timeStamp })
      const wanted = drag.height - (event.clientY - drag.y)
      const height = Math.min(drag.tall ?? drag.low, Math.max(drag.low, wanted))
      box = { height, down: Math.max(0, drag.low - wanted) }
      sheet.style.height = `${box.height}px`
      sheet.style.maxHeight = `${box.height}px`
      sheet.style.transform = `translateY(${box.down}px)`
    })

    const onEnd = safe((event: PointerEvent) => {
      if (event.pointerId !== down?.id) return
      down = null
      if (!drag) return
      const { low, tall } = drag
      drag = null
      chosen.current = true
      // The click that follows belongs to the drag, not to the button under the finger.
      setTimeout(() => {
        swallow = false
      }, 50)
      const first = marks.find((m) => event.timeStamp - m.t < SPEED_MS)
      const time = first ? event.timeStamp - first.t : 0
      const velocity = first && time > 0 ? (event.clientY - first.y) / time : 0
      const cancelled = event.type === 'pointercancel'
      const target = sheetTarget({
        height: box.height - box.down,
        velocity: cancelled ? 0 : velocity,
        low,
        tall,
      })
      const { mayClose, onClose } = latest.current
      if (target !== 'closed' || cancelled || mayClose?.() === false) {
        settleRef.current(target === 'closed' ? 'half' : target, box)
        return
      }
      const close = safe(() => {
        // Already off the screen, so it does not play its leaving animation as well.
        sheet.dataset.gone = ''
        onClose()
      })
      const out = slide(sheet, box, { height: box.height, down: box.height })
      if (!out) {
        close()
        return
      }
      sheet.style.transform = `translateY(${box.height}px)`
      out.onfinish = close
    })

    const onClick = safe((event: MouseEvent) => {
      if (!swallow) return
      swallow = false
      event.preventDefault()
      event.stopPropagation()
    })

    sheet.addEventListener('pointerdown', onDown)
    sheet.addEventListener('pointermove', onMove)
    sheet.addEventListener('pointerup', onEnd)
    sheet.addEventListener('pointercancel', onEnd)
    sheet.addEventListener('click', onClick, true)
    return () => {
      sheet.removeEventListener('pointerdown', onDown)
      sheet.removeEventListener('pointermove', onMove)
      sheet.removeEventListener('pointerup', onEnd)
      sheet.removeEventListener('pointercancel', onEnd)
      sheet.removeEventListener('click', onClick, true)
      letGo(sheet)
    }
  }, [active])

  return { stop: active && stop ? stop : undefined, toggle, sizeFor }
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

function hiddenBy(sheet: HTMLElement, span: { top: number; bottom: number }): number {
  let top = sheet.getBoundingClientRect().top - shiftY(sheet)
  // A thread is still loading here, so this is where its sheet will end up.
  if (sheet.dataset.stop) {
    const { inset, half } = measure()
    top = innerHeight - inset - half
  }
  return scrollAboveSheet(span, top, SHEET_CLEARANCE)
}

/** Brings the pin itself into view: on empty space, or on an element too tall to show whole. */
export function revealPinAboveSheet(
  y: number,
  el: Element | null,
  sheet: HTMLElement | null,
): boolean {
  if (!sheet?.isConnected || (el && scrollsInside(el))) return false
  const delta = hiddenBy(sheet, { top: y - PIN_SIZE, bottom: y })
  if (delta === 0) return false
  window.scrollBy({ top: delta, behavior: 'instant' })
  return true
}

export function revealAboveSheet(
  el: Element | null | undefined,
  sheet: HTMLElement | null,
): boolean {
  if (!el?.isConnected || !sheet?.isConnected) return false
  const rect = el.getBoundingClientRect()
  const delta = hiddenBy(sheet, { top: rect.top, bottom: rect.top + rect.height })
  if (delta === 0) return false
  if (scrollsInside(el)) el.scrollIntoView({ block: 'center', inline: 'nearest' })
  else window.scrollBy({ top: delta, behavior: 'instant' })
  return true
}
