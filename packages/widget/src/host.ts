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
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'contextmenu',
  'focusin',
  'focusout',
] as const

function stopAtHost(event: Event) {
  event.stopPropagation()
}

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
  for (const type of CONTAINED_EVENTS) host.addEventListener(type, stopAtHost)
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
  mounted?.remove()
  mounted = null
}
