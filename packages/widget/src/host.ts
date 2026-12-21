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

export function mountHost(): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement('stet-root')
  const popover = typeof host.showPopover === 'function'
  if (popover) host.setAttribute('popover', 'manual')
  for (const [name, value] of LAYOUT) host.style.setProperty(name, value, 'important')
  const root = host.attachShadow({ mode: 'open' })
  document.documentElement.appendChild(host)
  if (popover) {
    try {
      host.showPopover()
    } catch {}
  }
  return { host, root }
}
