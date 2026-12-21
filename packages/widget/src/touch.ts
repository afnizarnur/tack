import { signal } from '@preact/signals'
import { safe } from './sync'
import { TAP_SLOP } from './ui/metrics'

export const TAP_MS = 500

export type PointerMark = { x: number; y: number; t: number }

export function isTap(down: PointerMark, up: PointerMark, scrolled: boolean): boolean {
  if (scrolled) return false
  if (up.t - down.t > TAP_MS) return false
  return Math.hypot(up.x - down.x, up.y - down.y) <= TAP_SLOP
}

function coarse(): boolean {
  try {
    return matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}

export const touchActive = signal(coarse())

export function isTouchPointer(event: { pointerType?: string }): boolean {
  return event.pointerType === 'touch'
}

export function watchPointerKind(): () => void {
  const onPointer = safe((event: PointerEvent) => {
    if (event.pointerType === 'touch') touchActive.value = true
    else if (event.pointerType === 'mouse') touchActive.value = false
  })
  const onTouch = safe(() => {
    touchActive.value = true
  })
  window.addEventListener('pointerdown', onPointer, { capture: true, passive: true })
  window.addEventListener('touchstart', onTouch, { capture: true, passive: true })
  return () => {
    window.removeEventListener('pointerdown', onPointer, { capture: true })
    window.removeEventListener('touchstart', onTouch, { capture: true })
  }
}
