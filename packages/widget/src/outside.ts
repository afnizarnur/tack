import { fromHost } from './host'
import type { State } from './state'
import { safe } from './sync'
import { TAP_SLOP } from './ui/metrics'

export function installOutside(state: State): () => void {
  let down: { x: number; y: number } | null = null
  const onDown = safe((event: PointerEvent) => {
    down = event.isTrusted && !fromHost(event) ? { x: event.clientX, y: event.clientY } : null
  })
  const onClick = safe((event: MouseEvent) => {
    const start = down
    if (!event.isTrusted || fromHost(event) || !start) return
    down = null
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP) return
    state.pageClicked()
  })
  window.addEventListener('pointerdown', onDown, { capture: true, passive: true })
  window.addEventListener('click', onClick, { capture: true, passive: true })
  return () => {
    window.removeEventListener('pointerdown', onDown, { capture: true })
    window.removeEventListener('click', onClick, { capture: true })
  }
}
