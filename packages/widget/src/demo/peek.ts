import type { State } from '../state'
import { safe } from '../sync'

export const DEMO_KEY = 'demo'
const PEEK = 'tack:peek'

/** Asks the widget to open a thread without taking focus or marking it read. False if it did not. */
export function askToPeek(host: Element, id: string): boolean {
  return !host.dispatchEvent(new CustomEvent(PEEK, { detail: id, cancelable: true }))
}

/** The widget's side of it. Only installed for the demo's own key. */
export function installPeek(state: State, host: HTMLElement, root: ShadowRoot): () => void {
  const onPeek = safe((event: Event) => {
    if (state.peek((event as CustomEvent<string>).detail)) event.preventDefault()
  })
  const onUse = safe((event: Event) => {
    if (event.target instanceof Element && event.target.closest('.card')) state.usePeeked()
  })
  host.addEventListener(PEEK, onPeek)
  root.addEventListener('focusin', onUse)
  root.addEventListener('pointerdown', onUse)
  return () => {
    host.removeEventListener(PEEK, onPeek)
    root.removeEventListener('focusin', onUse)
    root.removeEventListener('pointerdown', onUse)
  }
}
