import { safe } from './sync'

const LAYOUT: [string, string][] = [
  ['display', 'block'],
  ['position', 'fixed'],
  ['inset', '0'],
  ['width', 'auto'],
  ['height', 'auto'],
  ['min-width', '0'],
  ['min-height', '0'],
  ['max-width', 'none'],
  ['max-height', 'none'],
  ['margin', '0'],
  ['padding', '0'],
  ['border', '0'],
  ['background', 'transparent'],
  ['overflow', 'visible'],
  ['pointer-events', 'none'],
  ['opacity', '1'],
  ['visibility', 'visible'],
  ['transform', 'none'],
  ['filter', 'none'],
  ['clip-path', 'none'],
  ['contain', 'none'],
  ['z-index', '2147483647'],
]

export const hostRule = `:host{all:initial!important;${LAYOUT.map(([name, value]) => `${name}:${value}!important`).join(';')}}`

let mounted: HTMLElement | null = null

export const CONTAINED_EVENTS = [
  'keydown',
  'keyup',
  'keypress',
  'paste',
  'copy',
  'cut',
  'beforeinput',
  'input',
  'compositionstart',
  'compositionupdate',
  'compositionend',
  'pointerdown',
  'pointerup',
  'pointercancel',
  'touchstart',
  'touchmove',
  'touchend',
  'touchcancel',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'contextmenu',
  'focusin',
  'focusout',
] as const

const RELAYED_FOCUS = ['focusin', 'focusout', 'focus', 'blur'] as const
const DIALOGS = 'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"]'

export const SCROLL_AREA = 'data-stet-scroll'

function stopAtHost(event: Event) {
  event.stopPropagation()
}

function stopWheelInScrollArea(event: Event) {
  const inArea = event
    .composedPath()
    .some((node) => node instanceof Element && node.hasAttribute(SCROLL_AREA))
  if (inArea) event.stopPropagation()
}

export function currentHost(): HTMLElement | null {
  return mounted
}

export function fromHost(event: Event, host: Element | null = mounted): boolean {
  return !!host && event.composedPath().includes(host)
}

export function relay<E extends Event>(event: E, clone: (inner: EventTarget) => E): boolean {
  const inner = event.composedPath()[0]
  if (!inner) return false
  event.stopImmediatePropagation()
  const copy = clone(inner)
  inner.dispatchEvent(copy)
  if (copy.defaultPrevented && event.cancelable) event.preventDefault()
  return copy.defaultPrevented
}

const relayFocus = safe((event: Event) => {
  const host = mounted
  if (!host || !(event instanceof FocusEvent) || !fromHost(event, host)) return
  relay(event, () => {
    const related = event.relatedTarget
    return new FocusEvent(event.type, {
      bubbles: event.bubbles,
      cancelable: event.cancelable,
      composed: false,
      relatedTarget: related,
    })
  })
})

const hideLeavingDialog = safe((event: Event) => {
  const host = mounted
  if (!host || !(event instanceof FocusEvent) || event.relatedTarget !== host) return
  const target = event.target
  if (target instanceof Element && target.closest(DIALOGS)) event.stopImmediatePropagation()
})

export function raiseHost(): void {
  const host = mounted
  if (!host || typeof host.hidePopover !== 'function' || !host.hasAttribute('popover')) return
  const focused = host.shadowRoot?.activeElement
  try {
    host.hidePopover()
  } catch {}
  try {
    host.showPopover()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  } catch {}
}

export function mountHost(): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement('stet-root')
  const popover = typeof host.showPopover === 'function'
  if (popover) host.setAttribute('popover', 'manual')
  for (const [name, value] of LAYOUT) host.style.setProperty(name, value, 'important')
  const root = host.attachShadow({ mode: 'open' })
  for (const type of CONTAINED_EVENTS) host.addEventListener(type, stopAtHost, { passive: true })
  host.addEventListener('wheel', stopWheelInScrollArea, { passive: true })
  for (const type of RELAYED_FOCUS) window.addEventListener(type, relayFocus, true)
  document.addEventListener('focusout', hideLeavingDialog)
  document.documentElement.appendChild(host)
  if (popover) {
    try {
      host.showPopover()
    } catch {}
  }
  mounted = host
  return { host, root }
}

export function unmountHost(): void {
  for (const type of RELAYED_FOCUS) window.removeEventListener(type, relayFocus, true)
  document.removeEventListener('focusout', hideLeavingDialog)
  mounted?.remove()
  mounted = null
}
